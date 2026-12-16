import { randomBytes } from 'node:crypto';
import { DatosInvalidosError, ErrorAplicacion, NoEncontradoError, ReglaNegocioError } from '../../../shared/dominio/errores';
import { diaEnLima } from '../../../shared/dominio/fecha-lima';
import { Reloj } from '../../../shared/dominio/reloj';
import { CambiosMedico, Medico } from '../dominio/medico';
import { diaIsoDe } from '../dominio/programacion';
import { RepositorioCatalogo, RepositorioProgramaciones, RepositorioTurnos, ResultadoSincronizacion } from '../dominio/repositorios';
import { DirectorioPacientes, Notificador } from '../dominio/servicios-externos';
import {
  Ausencia, Bloqueo, CANALES, PATRON_CANALES, TIPOS_AUSENCIA, TIPOS_TURNO, TOPE_HORAS_MES, TURNOS, TipoAusencia, TipoTurno, Turno,
  ausenciaDelDia, diasDelMes, esMesValido, esTipoTurno, horasDelMes, mesDe, moverDia, seCruzan, validarAusencia, validarBloqueo, validarTurno,
} from '../dominio/turnos';
import { PlanificadorAgenda } from './planificador-agenda';

const DIAS_SEMANA = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const nuevoId = (prefijo: string) => `${prefijo}-${randomBytes(4).toString('hex')}`;

/** Avisa por SMS a los pacientes cuyas citas quedaron por reprogramar (RT-12). Devuelve cuántos avisos salieron. */
export async function avisarAfectadas(
  r: ResultadoSincronizacion, catalogo: RepositorioCatalogo, pacientes: DirectorioPacientes, notificador: Notificador,
): Promise<number> {
  let enviados = 0;
  for (const a of r.afectadas) {
    try {
      const [paciente, especialidad, establecimiento] = await Promise.all([
        pacientes.obtener(a.pacienteId), catalogo.especialidad(a.especialidadId), catalogo.establecimiento(a.establecimientoId),
      ]);
      const ok = await notificador.citaPorReprogramar({
        celular: paciente.celular, codigo: a.codigo, fechaHora: a.fechaHora, consultorio: a.consultorio,
        especialidad: especialidad?.nombre ?? a.especialidadId, establecimiento: establecimiento?.nombreCorto ?? a.establecimientoId,
      });
      if (ok) enviados++;
    } catch {
      // RN-13: si el SMS falla, la cita igual aparece "por reprogramar" en la web del paciente.
    }
  }
  return enviados;
}

/**
 * Spec 012 · Lado del ADMINISTRADOR: médicos, rol de turnos mensual, ausencias y bloqueos de agenda.
 * Cada cambio rehace los cupos de los días afectados (RT-11) y avisa a los pacientes que pierden su horario (RT-12).
 */
export class TurnosMedicosUseCase {
  private readonly planificador: PlanificadorAgenda;

  constructor(
    private readonly repo: RepositorioTurnos,
    private readonly catalogo: RepositorioCatalogo,
    private readonly programaciones: RepositorioProgramaciones,
    private readonly pacientes: DirectorioPacientes,
    private readonly notificador: Notificador,
    private readonly reloj: Reloj,
  ) {
    this.planificador = new PlanificadorAgenda(repo, reloj);
  }

  private hoy() {
    return diaEnLima(this.reloj.ahora());
  }

  /** Definiciones que la web usa para dibujar el calendario y la leyenda. */
  definiciones() {
    return {
      turnos: TIPOS_TURNO.map((tipo) => ({ tipo, ...TURNOS[tipo] })),
      tiposAusencia: TIPOS_AUSENCIA,
      canales: CANALES.map((canal) => ({ canal, porCada10: PATRON_CANALES.filter((c) => c === canal).length })),
      topeHorasMes: TOPE_HORAS_MES,
    };
  }

  // ---------- Médicos ----------

  async listarMedicos(filtro: { establecimientoId?: unknown; especialidadId?: unknown }) {
    const f = {
      establecimientoId: typeof filtro.establecimientoId === 'string' && filtro.establecimientoId ? filtro.establecimientoId : undefined,
      especialidadId: typeof filtro.especialidadId === 'string' && filtro.especialidadId ? filtro.especialidadId : undefined,
    };
    const medicos = await this.repo.medicos(f);
    return Promise.all(medicos.map((m) => this.vistaMedico(m)));
  }

  /** RT-01: alta de un médico en un servicio que el establecimiento ya atiende. */
  async crearMedico(cuerpo: Record<string, unknown>) {
    const { establecimientoId, especialidadId } = cuerpo;
    if (typeof establecimientoId !== 'string' || !(await this.catalogo.establecimiento(establecimientoId))) {
      throw new NoEncontradoError('ESTABLECIMIENTO_NO_EXISTE', 'El establecimiento no existe');
    }
    const servicios = await this.catalogo.especialidadesDelEstablecimiento(establecimientoId);
    if (typeof especialidadId !== 'string' || !servicios.some((e) => e.id === especialidadId)) {
      throw new NoEncontradoError('SERVICIO_NO_EXISTE', 'El establecimiento no atiende esa especialidad');
    }
    const medico = Medico.crear({
      id: nuevoId('med'),
      cmp: cuerpo.cmp as string,
      nombres: cuerpo.nombres as string,
      dni: (cuerpo.dni as string | null | undefined) ?? null,
      establecimientoId,
      especialidadId,
      consultorio: cuerpo.consultorio as string,
      duracionMin: (cuerpo.duracionMin as number | undefined) ?? 20,
      activo: true,
    });
    await this.unicos(medico);
    await this.repo.guardarMedico(medico);
    return this.vistaMedico(medico);
  }

  /** RT-01: cambia datos del médico y rehace sus cupos (consultorio, duración o activo cambian los cupos). */
  async cambiarMedico(id: string, cuerpo: Record<string, unknown>) {
    const medico = await this.medicoExistente(id);
    const cambios: CambiosMedico = {};
    for (const clave of ['cmp', 'nombres', 'dni', 'consultorio', 'duracionMin', 'activo'] as const) {
      if (cuerpo[clave] !== undefined) (cambios as Record<string, unknown>)[clave] = cuerpo[clave];
    }
    if (!Object.keys(cambios).length) throw new DatosInvalidosError('No hay cambios que guardar');
    medico.cambiar(cambios);
    await this.unicos(medico);
    await this.repo.guardarMedico(medico);
    const r = await this.planificador.sincronizar(medico);
    return { medico: await this.vistaMedico(medico), ...(await this.resumenSincronizacion(r)) };
  }

  private async unicos(medico: Medico) {
    const porCmp = await this.repo.medicoPorCmp(medico.cmp);
    if (porCmp && porCmp.id !== medico.id) throw new ErrorAplicacion('REGLA_NEGOCIO', 'CMP_EXISTENTE', 'Ya hay un médico con ese CMP');
    if (medico.dni) {
      const porDni = await this.repo.medicoPorDni(medico.dni);
      if (porDni && porDni.id !== medico.id) throw new ErrorAplicacion('REGLA_NEGOCIO', 'DNI_MEDICO_EXISTENTE', 'Ese DNI ya está vinculado a otro médico');
    }
  }

  private async medicoExistente(id: string) {
    const medico = await this.repo.medico(id);
    if (!medico) throw new NoEncontradoError('MEDICO_NO_EXISTE', 'El médico no existe');
    return medico;
  }

  // ---------- Rol mensual ----------

  /** RT-13: rol del mes de un servicio: un renglón por médico, una columna por día. */
  async rolDelMes(filtro: { establecimientoId?: unknown; especialidadId?: unknown; mes?: unknown }) {
    const mes = esMesValido(filtro.mes) ? filtro.mes : mesDe(this.hoy());
    if (typeof filtro.establecimientoId !== 'string' || typeof filtro.especialidadId !== 'string') {
      throw new DatosInvalidosError('Elige el establecimiento y el servicio');
    }
    const medicos = await this.repo.medicos({ establecimientoId: filtro.establecimientoId, especialidadId: filtro.especialidadId });
    const dias = diasDelMes(mes);
    const ids = medicos.map((m) => m.id);
    const [turnos, ausencias, bloqueos] = await Promise.all([
      this.repo.turnos(ids, dias[0], dias[dias.length - 1]), this.repo.ausencias(ids), this.repo.bloqueos(ids, dias[0], dias[dias.length - 1]),
    ]);
    const hoy = this.hoy();
    return {
      mes,
      hoy,
      dias: dias.map((dia) => ({ dia, numero: Number(dia.slice(8)), diaSemana: DIAS_SEMANA[diaIsoDe(dia)], domingo: diaIsoDe(dia) === 7, pasado: dia < hoy })),
      medicos: await Promise.all(medicos.map(async (m) => {
        const propios = turnos.filter((t) => t.medicoId === m.id);
        const aus = ausencias.filter((a) => a.medicoId === m.id && !a.anulada && a.hasta >= dias[0] && a.desde <= dias[dias.length - 1]);
        return {
          medico: await this.vistaMedico(m),
          horas: horasDelMes(propios, mes),
          turnos: Object.fromEntries(propios.map((t) => [t.dia, t.tipo])),
          ausencias: aus,
          /** Días del mes con ausencia: la web los pinta encima del turno. */
          ausente: Object.fromEntries(dias.filter((d) => ausenciaDelDia(aus, d)).map((d) => [d, ausenciaDelDia(aus, d)!.tipo])),
          bloqueos: bloqueos.filter((b) => b.medicoId === m.id && !b.anulado),
        };
      })),
    };
  }

  /** RT-02 a RT-07: asigna el turno de un día y rehace sus cupos. */
  async asignarTurno(medicoId: string, dia: unknown, tipo: unknown) {
    const medico = await this.medicoExistente(medicoId);
    if (typeof dia !== 'string') throw new DatosInvalidosError('La fecha debe tener el formato AAAA-MM-DD');
    if (!esTipoTurno(tipo)) throw new DatosInvalidosError(`El turno debe ser uno de: ${TIPOS_TURNO.join(', ')}`, 'TURNO_INVALIDO');
    const turnos = await this.repo.turnos([medico.id], moverDia(`${mesDe(dia)}-01`, -1), moverDia(`${mesDe(dia)}-01`, 32));
    const ausencias = await this.repo.ausencias([medico.id]);
    validarTurno({
      medico, dia, tipo, hoy: this.hoy(), turnos, ausencias,
      consultorioOcupadoPor: TURNOS[tipo].consulta ? await this.consultorioOcupadoPor(medico, dia, tipo) : null,
    });
    await this.repo.guardarTurnos([{ medicoId: medico.id, dia, tipo }]);
    const r = await this.planificador.sincronizar(medico, [dia]);
    const nuevos = [...turnos.filter((t) => t.dia !== dia), { medicoId: medico.id, dia, tipo }];
    return { medicoId: medico.id, dia, tipo, horasMes: horasDelMes(nuevos, mesDe(dia)), ...(await this.resumenSincronizacion(r)) };
  }

  /**
   * RT-14: copia el rol del mes anterior al mes pedido: cada día toma el turno del mismo día de la semana
   * del mes anterior (4 semanas antes, o 5 para los últimos días). Solo llena días futuros sin turno; los que rompen una regla se saltan y se informan.
   */
  async copiarMesAnterior(cuerpo: Record<string, unknown>) {
    const { establecimientoId, especialidadId, mes } = cuerpo;
    if (!esMesValido(mes)) throw new DatosInvalidosError('El mes debe tener el formato AAAA-MM');
    if (typeof establecimientoId !== 'string' || typeof especialidadId !== 'string') throw new DatosInvalidosError('Elige el establecimiento y el servicio');
    const medicos = await this.repo.medicos({ establecimientoId, especialidadId });
    const dias = diasDelMes(mes).filter((d) => d >= this.hoy());
    const omitidos: { medico: string; dia: string; motivo: string }[] = [];
    let copiados = 0;
    let afectadas = 0;
    for (const medico of medicos.filter((m) => m.activo)) {
      const turnos = await this.repo.turnos([medico.id], moverDia(`${mes}-01`, -35), moverDia(`${mes}-01`, 32));
      const ausencias = await this.repo.ausencias([medico.id]);
      const nuevos: Turno[] = [];
      for (const dia of dias) {
        if (turnos.some((t) => t.dia === dia)) continue;
        // Mismo día de la semana del mes anterior: 4 semanas antes (o 5 para los últimos días del mes).
        const fuente = moverDia(dia, -28) < `${mes}-01` ? moverDia(dia, -28) : moverDia(dia, -35);
        const origen = turnos.find((t) => t.dia === fuente);
        if (!origen) continue;
        const candidato = { medicoId: medico.id, dia, tipo: origen.tipo };
        try {
          validarTurno({
            medico, dia, tipo: origen.tipo, hoy: this.hoy(), turnos, ausencias,
            consultorioOcupadoPor: TURNOS[origen.tipo].consulta ? await this.consultorioOcupadoPor(medico, dia, origen.tipo, nuevos) : null,
          });
        } catch (e) {
          if (origen.tipo !== 'L') omitidos.push({ medico: medico.nombres, dia, motivo: e instanceof Error ? e.message : String(e) });
          candidato.tipo = 'L';
        }
        turnos.push(candidato);
        nuevos.push(candidato);
      }
      if (nuevos.length) {
        await this.repo.guardarTurnos(nuevos);
        copiados += nuevos.filter((t) => t.tipo !== 'L').length;
        const r = await this.planificador.sincronizar(medico, nuevos.map((t) => t.dia));
        afectadas += r.afectadas.length;
      }
    }
    return { mes, copiados, omitidos, citasAfectadas: afectadas };
  }

  /**
   * RT-05: ¿quién usa ya el consultorio del médico ese día en esa franja?
   * Otro médico del rol (con turno de consulta y sin ausencia) o un horario fijo activo (spec 010).
   */
  private async consultorioOcupadoPor(medico: Medico, dia: string, tipo: TipoTurno, pendientes: Turno[] = []): Promise<string | null> {
    const franja = { inicio: TURNOS[tipo].inicio, fin: TURNOS[tipo].fin };
    const mismoConsultorio = (c: string) => c.trim().toLowerCase() === medico.consultorio.trim().toLowerCase();
    const otros = (await this.repo.medicos({ establecimientoId: medico.establecimientoId }))
      .filter((m) => m.id !== medico.id && m.activo && mismoConsultorio(m.consultorio));
    if (otros.length) {
      const [turnos, ausencias] = await Promise.all([this.repo.turnos(otros.map((m) => m.id), dia, dia), this.repo.ausencias(otros.map((m) => m.id))]);
      for (const t of [...turnos, ...pendientes.filter((p) => p.dia === dia && otros.some((m) => m.id === p.medicoId))]) {
        const def = TURNOS[t.tipo];
        const ausente = ausenciaDelDia(ausencias.filter((a) => a.medicoId === t.medicoId), dia);
        if (def.consulta && !ausente && seCruzan(franja, def)) return otros.find((m) => m.id === t.medicoId)!.nombres;
      }
    }
    const fijos = (await this.programaciones.listar(medico.establecimientoId)).map((p) => p.instantanea())
      .filter((p) => p.activa && mismoConsultorio(p.consultorio) && p.dias.includes(diaIsoDe(dia)));
    const fijo = fijos.find((p) => seCruzan(franja, { inicio: p.horaInicio, fin: p.horaFin }));
    return fijo ? `${fijo.medico} (horario fijo ${fijo.horaInicio}–${fijo.horaFin})` : null;
  }

  // ---------- Ausencias y bloqueos ----------

  /** RT-08: vacaciones, licencia o capacitación. Los cupos de esos días se anulan y las citas pasan a reprogramar (RT-12). */
  async registrarAusencia(medicoId: string, cuerpo: Record<string, unknown>) {
    const medico = await this.medicoExistente(medicoId);
    validarAusencia({ tipo: cuerpo.tipo, desde: cuerpo.desde, hasta: cuerpo.hasta, motivo: cuerpo.motivo }, this.hoy());
    const desde = cuerpo.desde as string;
    const hasta = cuerpo.hasta as string;
    const cruce = (await this.repo.ausencias([medico.id])).find((a) => !a.anulada && a.desde <= hasta && desde <= a.hasta);
    if (cruce) throw new ReglaNegocioError('AUSENCIA_SUPERPUESTA', `RT-08: ya hay una ausencia del ${cruce.desde} al ${cruce.hasta}`);
    const ausencia: Ausencia = {
      id: nuevoId('aus'), medicoId: medico.id, tipo: cuerpo.tipo as TipoAusencia, desde, hasta,
      motivo: typeof cuerpo.motivo === 'string' ? cuerpo.motivo.trim() : '', anulada: false,
    };
    await this.repo.guardarAusencia(ausencia);
    const r = await this.planificador.sincronizar(medico, this.diasEntre(desde, hasta));
    return { ausencia, ...(await this.resumenSincronizacion(r)) };
  }

  /** RT-08: anular una ausencia devuelve los cupos y restablece las citas que aún no se reprogramaron. */
  async anularAusencia(id: string) {
    const ausencia = await this.repo.ausencia(id);
    if (!ausencia || ausencia.anulada) throw new NoEncontradoError('AUSENCIA_NO_EXISTE', 'La ausencia no existe');
    if (ausencia.hasta < this.hoy()) throw new ReglaNegocioError('DIA_PASADO', 'RT-08: esa ausencia ya terminó');
    ausencia.anulada = true;
    await this.repo.guardarAusencia(ausencia);
    const medico = await this.medicoExistente(ausencia.medicoId);
    const r = await this.planificador.sincronizar(medico, this.diasEntre(ausencia.desde, ausencia.hasta));
    return { ausencia, ...(await this.resumenSincronizacion(r)) };
  }

  /** RT-09: bloquea unas horas de un día con turno de consulta (reunión, junta médica, procedimiento). */
  async registrarBloqueo(medicoId: string, cuerpo: Record<string, unknown>) {
    const medico = await this.medicoExistente(medicoId);
    validarBloqueo({ dia: cuerpo.dia, horaInicio: cuerpo.horaInicio, horaFin: cuerpo.horaFin, motivo: cuerpo.motivo }, this.hoy());
    const dia = cuerpo.dia as string;
    const turno = (await this.repo.turnos([medico.id], dia, dia))[0];
    if (!turno || !TURNOS[turno.tipo].consulta) {
      throw new ReglaNegocioError('SIN_TURNO_DE_CONSULTA', 'RT-09: ese día el médico no tiene turno de consulta');
    }
    const bloqueo: Bloqueo = {
      id: nuevoId('blq'), medicoId: medico.id, dia, horaInicio: cuerpo.horaInicio as string, horaFin: cuerpo.horaFin as string,
      motivo: (cuerpo.motivo as string).trim(), anulado: false,
    };
    await this.repo.guardarBloqueo(bloqueo);
    const r = await this.planificador.sincronizar(medico, [dia]);
    return { bloqueo, ...(await this.resumenSincronizacion(r)) };
  }

  async anularBloqueo(id: string) {
    const bloqueo = await this.repo.bloqueo(id);
    if (!bloqueo || bloqueo.anulado) throw new NoEncontradoError('BLOQUEO_NO_EXISTE', 'El bloqueo no existe');
    bloqueo.anulado = true;
    await this.repo.guardarBloqueo(bloqueo);
    const medico = await this.medicoExistente(bloqueo.medicoId);
    const r = await this.planificador.sincronizar(medico, [bloqueo.dia]);
    return { bloqueo, ...(await this.resumenSincronizacion(r)) };
  }

  private diasEntre(desde: string, hasta: string) {
    const dias: string[] = [];
    for (let d = desde; d <= hasta; d = moverDia(d, 1)) dias.push(d);
    return dias;
  }

  private async resumenSincronizacion(r: ResultadoSincronizacion) {
    const avisosEnviados = await avisarAfectadas(r, this.catalogo, this.pacientes, this.notificador);
    return { cuposOfrecidos: r.ofrecidos, cuposAnulados: r.anulados, citasAfectadas: r.afectadas.length, citasRestablecidas: r.restablecidas, avisosEnviados };
  }

  private async vistaMedico(m: Medico) {
    const d = m.instantanea();
    const [establecimiento, especialidad] = await Promise.all([this.catalogo.establecimiento(d.establecimientoId), this.catalogo.especialidad(d.especialidadId)]);
    return {
      ...d,
      establecimiento: establecimiento?.nombreCorto ?? d.establecimientoId,
      especialidad: especialidad?.nombre ?? d.especialidadId,
    };
  }
}
