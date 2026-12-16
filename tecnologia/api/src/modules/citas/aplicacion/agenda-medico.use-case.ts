import { DatosInvalidosError, ErrorAplicacion, NoEncontradoError, ReglaNegocioError } from '../../../shared/dominio/errores';
import { diaEnLima, esDiaValido, formatoLima, sumarDias } from '../../../shared/dominio/fecha-lima';
import { Reloj } from '../../../shared/dominio/reloj';
import { Atencion, CIE10, DatosAtencion } from '../dominio/atencion';
import { Cita } from '../dominio/cita';
import { EstadoCita } from '../dominio/estado-cita';
import { Medico } from '../dominio/medico';
import { RepositorioAtenciones, RepositorioCatalogo, RepositorioCitas, RepositorioTurnos } from '../dominio/repositorios';
import { DirectorioPacientes } from '../dominio/servicios-externos';
import { TURNOS, ausenciaDelDia, diasDelMes, esMesValido, horasDelMes, mesDe } from '../dominio/turnos';

/** Cómo ve el médico cada cita de su agenda. */
export type EstadoAgendaMedico = 'POR_LLEGAR' | 'EN_ESPERA' | 'ATENDIDA' | 'NO_ASISTIO' | 'NO_LLEGO';

/** RM-03: el médico ve su agenda desde 7 días atrás hasta 30 días adelante. */
export const DIAS_ATRAS_AGENDA = 7;
export const DIAS_ADELANTE_AGENDA = 30;
/** RM-09: atenciones previas que se muestran en el historial. */
export const LIMITE_HISTORIAL = 10;

/**
 * Spec 013 · Rol MÉDICO: "Mi agenda" (pacientes del día por hora), registro de la atención
 * (signos vitales, motivo, diagnóstico CIE-10, indicaciones) e historial del paciente en la red.
 */
export class AgendaMedicoUseCase {
  constructor(
    private readonly turnos: RepositorioTurnos,
    private readonly citas: RepositorioCitas,
    private readonly atenciones: RepositorioAtenciones,
    private readonly catalogo: RepositorioCatalogo,
    private readonly pacientes: DirectorioPacientes,
    private readonly reloj: Reloj,
  ) {}

  /** RM-01: la cuenta MEDICO se vincula a un médico por su DNI (lo hace el administrador). */
  private async medicoDe(dni: string): Promise<Medico> {
    const medico = await this.turnos.medicoPorDni(dni);
    if (!medico || !medico.activo) {
      throw new ErrorAplicacion('PROHIBIDO', 'SIN_MEDICO', 'Tu cuenta no está vinculada a un médico activo; pide al administrador que la vincule');
    }
    return medico;
  }

  /** RM-02: una cita de otro médico responde 404, como si no existiera. */
  private async citaPropia(medico: Medico, citaId: string): Promise<Cita> {
    const cita = await this.citas.buscarPorId(citaId);
    if (!cita || !cita.esDelMedico(medico.id)) throw new NoEncontradoError('CITA_NO_EXISTE', 'La cita no existe');
    return cita;
  }

  private async perfil(medico: Medico) {
    const [establecimiento, especialidad] = await Promise.all([
      this.catalogo.establecimiento(medico.establecimientoId), this.catalogo.especialidad(medico.especialidadId),
    ]);
    return {
      id: medico.id, nombres: medico.nombres, cmp: medico.cmp, consultorio: medico.consultorio, duracionMin: medico.duracionMin,
      establecimiento: establecimiento?.nombreCorto ?? medico.establecimientoId,
      especialidad: especialidad?.nombre ?? medico.especialidadId,
    };
  }

  /** RM-03: agenda de un día con su turno, ausencia, bloqueos, resumen y pacientes por hora. */
  async agenda(dni: string, fecha?: unknown) {
    const medico = await this.medicoDe(dni);
    const ahora = this.reloj.ahora();
    const hoy = diaEnLima(ahora);
    let dia = hoy;
    if (fecha !== undefined && fecha !== '') {
      if (!esDiaValido(fecha)) throw new DatosInvalidosError('La fecha debe tener el formato AAAA-MM-DD');
      if (fecha < diaEnLima(sumarDias(ahora, -DIAS_ATRAS_AGENDA)) || fecha > diaEnLima(sumarDias(ahora, DIAS_ADELANTE_AGENDA))) {
        throw new DatosInvalidosError(`Puedes ver tu agenda de ${DIAS_ATRAS_AGENDA} días atrás a ${DIAS_ADELANTE_AGENDA} días adelante`, 'FECHA_FUERA_DE_RANGO');
      }
      dia = fecha;
    }
    const [turno] = await this.turnos.turnos([medico.id], dia, dia);
    const [ausencias, bloqueos, citas] = await Promise.all([
      this.turnos.ausencias([medico.id]), this.turnos.bloqueos([medico.id], dia, dia), this.citas.delMedico(medico.id, dia),
    ]);
    const visibles = citas.filter((c) => c.estado !== EstadoCita.CANCELADA);
    const lista = await Promise.all(visibles.map((c) => this.aAgenda(c, ahora)));
    const contar = (e: EstadoAgendaMedico) => lista.filter((c) => c.estadoAgenda === e).length;
    const ausencia = ausenciaDelDia(ausencias, dia);
    return {
      medico: await this.perfil(medico),
      fecha: dia,
      hoy: dia === hoy,
      turno: turno ? { tipo: turno.tipo, ...TURNOS[turno.tipo] } : null,
      ausencia: ausencia ? { tipo: ausencia.tipo, desde: ausencia.desde, hasta: ausencia.hasta } : null,
      bloqueos: bloqueos.filter((b) => !b.anulado).map(({ horaInicio, horaFin, motivo }) => ({ horaInicio, horaFin, motivo })),
      resumen: {
        citas: lista.length, porLlegar: contar('POR_LLEGAR'), enEspera: contar('EN_ESPERA'),
        atendidas: contar('ATENDIDA'), noAsistieron: contar('NO_ASISTIO') + contar('NO_LLEGO'),
      },
      citas: lista,
    };
  }

  /** RM-05: el rol del mes del propio médico (solo lectura). */
  async rol(dni: string, mes?: unknown) {
    const medico = await this.medicoDe(dni);
    const m = esMesValido(mes) ? mes : mesDe(diaEnLima(this.reloj.ahora()));
    const dias = diasDelMes(m);
    const [turnos, ausencias] = await Promise.all([this.turnos.turnos([medico.id], dias[0], dias[dias.length - 1]), this.turnos.ausencias([medico.id])]);
    return {
      mes: m,
      horas: horasDelMes(turnos, m),
      dias: dias.map((dia) => {
        const t = turnos.find((x) => x.dia === dia);
        return { dia, turno: t?.tipo ?? null, ausencia: ausenciaDelDia(ausencias, dia)?.tipo ?? null };
      }),
    };
  }

  /** RM-09: ficha de atención: datos de la cita, la atención (si ya se registró) y las atenciones previas del paciente. */
  async atencion(dni: string, citaId: string) {
    const medico = await this.medicoDe(dni);
    const cita = await this.citaPropia(medico, citaId);
    const [registrada, previas] = await Promise.all([
      this.atenciones.deCita(cita.id), this.atenciones.delPaciente(cita.pacienteId, LIMITE_HISTORIAL + 1),
    ]);
    return {
      cita: await this.aAgenda(cita, this.reloj.ahora()),
      atencion: registrada ? await this.vista(registrada) : null,
      historial: await Promise.all(previas.filter((a) => a.citaId !== cita.id).slice(0, LIMITE_HISTORIAL).map((a) => this.vista(a))),
      cie10: CIE10,
    };
  }

  /**
   * RM-06 a RM-08: registra la atención y deja la cita ATENDIDA.
   * Pide que el paciente haya llegado (RA-05). Se puede corregir el mismo día de la cita.
   */
  async registrarAtencion(dni: string, citaId: string, cuerpo: Record<string, unknown>) {
    const medico = await this.medicoDe(dni);
    const cita = await this.citaPropia(medico, citaId);
    const ahora = this.reloj.ahora();
    const previa = await this.atenciones.deCita(cita.id);
    if (cita.estado === EstadoCita.ATENDIDA) {
      if (!previa || previa.medicoId !== medico.id || diaEnLima(cita.cupo.fechaHora) !== diaEnLima(ahora)) {
        throw new ReglaNegocioError('ATENCION_CERRADA', 'RM-08: la atención solo se corrige el mismo día de la cita');
      }
    } else {
      if (cita.cupo.fechaHora.getTime() - ahora.getTime() > 60 * 60_000) {
        throw new ReglaNegocioError('CITA_FUTURA', 'RM-06: la atención se registra el día de la cita, cuando el paciente ya llegó');
      }
      cita.atender(medico.establecimientoId); // RA-05: exige la llegada
    }
    const atencion = Atencion.registrar({
      citaId: cita.id, medicoId: medico.id, medico: medico.nombres, pacienteId: cita.pacienteId,
      especialidadId: cita.cupo.especialidadId, establecimientoId: cita.cupo.establecimientoId,
      fechaHora: cita.cupo.fechaHora, registradaEn: ahora,
    }, cuerpo);
    await this.atenciones.registrar(atencion, cita);
    return { cita: await this.aAgenda(cita, ahora), atencion: await this.vista(atencion) };
  }

  /** RM-04: pasada la tolerancia, el médico marca que el paciente no se presentó. */
  async noAsistio(dni: string, citaId: string) {
    const medico = await this.medicoDe(dni);
    const cita = await this.citaPropia(medico, citaId);
    const ahora = this.reloj.ahora();
    cita.marcarNoAsistio(ahora);
    await this.citas.actualizar(cita);
    return this.aAgenda(cita, ahora);
  }

  private estado(c: Cita, ahora: Date): EstadoAgendaMedico {
    if (c.estado === EstadoCita.ATENDIDA) return 'ATENDIDA';
    if (c.estado === EstadoCita.NO_ASISTIO) return 'NO_ASISTIO';
    if (c.llegadaEn) return 'EN_ESPERA';
    return c.vencioLaTolerancia(ahora) ? 'NO_LLEGO' : 'POR_LLEGAR';
  }

  private async aAgenda(c: Cita, ahora: Date) {
    const paciente = await this.pacientes.obtener(c.pacienteId).catch(() => null);
    return {
      citaId: c.id,
      codigo: c.codigo,
      fechaHora: formatoLima(c.cupo.fechaHora),
      paciente: paciente?.nombreCompleto ?? '—',
      dni: c.dniPaciente,
      canal: c.cupo.canal,
      estado: c.estado,
      estadoAgenda: this.estado(c, ahora),
      llegadaEn: c.llegadaEn ? formatoLima(c.llegadaEn) : null,
      porReprogramar: c.porReprogramar,
    };
  }

  private async vista(a: Atencion) {
    return vistaAtencion(a.instantanea(), this.catalogo, a.imc());
  }
}

/** Vista de una atención (la usan el médico y, sin datos internos, el paciente en su ficha). */
export async function vistaAtencion(d: DatosAtencion, catalogo: RepositorioCatalogo, imc: number | null) {
  const [especialidad, establecimiento] = await Promise.all([catalogo.especialidad(d.especialidadId), catalogo.establecimiento(d.establecimientoId)]);
  return {
    citaId: d.citaId,
    fechaHora: formatoLima(d.fechaHora),
    medico: d.medico,
    especialidad: especialidad?.nombre ?? d.especialidadId,
    establecimiento: establecimiento?.nombreCorto ?? d.establecimientoId,
    motivo: d.motivo,
    signos: d.signos,
    imc,
    diagnosticos: d.diagnosticos,
    indicaciones: d.indicaciones,
    proximoControlDias: d.proximoControlDias,
  };
}
