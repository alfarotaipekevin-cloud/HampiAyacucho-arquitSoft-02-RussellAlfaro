import { diaEnLima } from '../../../shared/dominio/fecha-lima';
import { Atencion, DatosAtencion } from '../dominio/atencion';
import { Cita } from '../dominio/cita';
import { DatosCupo } from '../dominio/cupo';
import { EstadoCita } from '../dominio/estado-cita';
import { DatosMedico, Medico } from '../dominio/medico';
import { CitaAfectada, RepositorioAtenciones, RepositorioTurnos, ResultadoSincronizacion } from '../dominio/repositorios';
import { Ausencia, Bloqueo, Turno } from '../dominio/turnos';
import { CitasMemoriaRepository, CuposMemoriaRepository } from './memoria.repositories';

/** Spec 012 · médicos, turnos, ausencias y bloqueos en memoria; sus cupos viven en el mismo CuposMemoriaRepository. */
export class TurnosMemoriaRepository implements RepositorioTurnos {
  private readonly filasMedicos = new Map<string, DatosMedico>();
  private readonly filasTurnos = new Map<string, Turno>();
  private readonly filasAusencias = new Map<string, Ausencia>();
  private readonly filasBloqueos = new Map<string, Bloqueo>();

  constructor(
    private readonly cupos: CuposMemoriaRepository,
    private readonly citas: CitasMemoriaRepository,
    semilla: { medicos?: DatosMedico[]; turnos?: Turno[] } = {},
  ) {
    semilla.medicos?.forEach((m) => this.filasMedicos.set(m.id, { ...m }));
    semilla.turnos?.forEach((t) => this.filasTurnos.set(`${t.medicoId}|${t.dia}`, { ...t }));
  }

  async medicos(filtro: { establecimientoId?: string; especialidadId?: string } = {}) {
    return [...this.filasMedicos.values()]
      .filter((m) => (!filtro.establecimientoId || m.establecimientoId === filtro.establecimientoId)
        && (!filtro.especialidadId || m.especialidadId === filtro.especialidadId))
      .sort((a, b) => a.nombres.localeCompare(b.nombres, 'es'))
      .map((m) => Medico.restaurar(m));
  }
  async medico(id: string) {
    const m = this.filasMedicos.get(id);
    return m ? Medico.restaurar(m) : null;
  }
  async medicoPorDni(dni: string) {
    const m = [...this.filasMedicos.values()].find((x) => x.dni === dni);
    return m ? Medico.restaurar(m) : null;
  }
  async medicoPorCmp(cmp: string) {
    const m = [...this.filasMedicos.values()].find((x) => x.cmp === cmp);
    return m ? Medico.restaurar(m) : null;
  }
  async guardarMedico(medico: Medico) {
    this.filasMedicos.set(medico.id, medico.instantanea());
  }

  async turnos(medicoIds: string[], desde: string, hasta: string) {
    return [...this.filasTurnos.values()]
      .filter((t) => medicoIds.includes(t.medicoId) && t.dia >= desde && t.dia <= hasta)
      .sort((a, b) => a.dia.localeCompare(b.dia))
      .map((t) => ({ ...t }));
  }
  async guardarTurnos(turnos: Turno[]) {
    turnos.forEach((t) => this.filasTurnos.set(`${t.medicoId}|${t.dia}`, { ...t }));
  }

  async ausencias(medicoIds: string[]) {
    return [...this.filasAusencias.values()].filter((a) => medicoIds.includes(a.medicoId)).map((a) => ({ ...a }));
  }
  async ausencia(id: string) {
    const a = this.filasAusencias.get(id);
    return a ? { ...a } : null;
  }
  async guardarAusencia(a: Ausencia) {
    this.filasAusencias.set(a.id, { ...a });
  }

  async bloqueos(medicoIds: string[], desde: string, hasta: string) {
    return [...this.filasBloqueos.values()].filter((b) => medicoIds.includes(b.medicoId) && b.dia >= desde && b.dia <= hasta).map((b) => ({ ...b }));
  }
  async bloqueo(id: string) {
    const b = this.filasBloqueos.get(id);
    return b ? { ...b } : null;
  }
  async guardarBloqueo(b: Bloqueo) {
    this.filasBloqueos.set(b.id, { ...b });
  }

  /** Sin "await" entre lecturas y escrituras: atómico en Node (RT-11, RT-12). */
  async sincronizarCupos(medico: Medico, dias: string[], deseados: DatosCupo[], ahora: Date): Promise<ResultadoSincronizacion> {
    const r: ResultadoSincronizacion = { ofrecidos: 0, anulados: 0, afectadas: [], restablecidas: 0 };
    const quiero = new Map(deseados.map((c) => [c.id, c]));
    const enDias = new Set(dias);
    const citaDe = (cupoId: string) => [...this.citas.filas.values()].find((c) => c.cupoId === cupoId && c.estado === EstadoCita.RESERVADA);
    for (const c of this.cupos.filas.values()) {
      if (c.medicoId !== medico.id || c.fechaHora <= ahora || !enDias.has(diaEnLima(c.fechaHora))) continue;
      c.medico = medico.nombres;
      c.consultorio = medico.consultorio;
      const deseado = quiero.get(c.id);
      if (c.estado === 'DISPONIBLE' && !deseado) { c.estado = 'ANULADO'; r.anulados++; }
      else if (c.estado === 'ANULADO' && deseado) { Object.assign(c, { estado: 'DISPONIBLE', canal: deseado.canal, suspendido: false }); r.ofrecidos++; }
      else if (c.estado === 'OCUPADO') {
        const cita = citaDe(c.id);
        if (!deseado && !c.suspendido) {
          c.suspendido = true;
          if (cita && !cita.porReprogramar) {
            cita.porReprogramar = true;
            r.afectadas.push(afectada(cita.id, cita.pacienteId, cita.codigo, c));
          }
        } else if (deseado && c.suspendido) {
          c.suspendido = false;
          if (cita?.porReprogramar) { cita.porReprogramar = false; r.restablecidas++; }
        }
      }
    }
    for (const c of deseados) {
      if (!this.cupos.filas.has(c.id)) { this.cupos.filas.set(c.id, { ...c, suspendido: false }); r.ofrecidos++; }
    }
    return r;
  }
}

const afectada = (citaId: string, pacienteId: string, codigo: string, c: DatosCupo): CitaAfectada => ({
  citaId, pacienteId, codigo, fechaHora: c.fechaHora, especialidadId: c.especialidadId, establecimientoId: c.establecimientoId, consultorio: c.consultorio,
});

/** Spec 013 · atenciones en memoria. */
export class AtencionesMemoriaRepository implements RepositorioAtenciones {
  private readonly filas = new Map<string, DatosAtencion>();

  constructor(private readonly citas: CitasMemoriaRepository) {}

  async registrar(atencion: Atencion, cita: Cita) {
    this.filas.set(atencion.citaId, atencion.instantanea());
    await this.citas.actualizar(cita);
  }
  async deCita(citaId: string) {
    const a = this.filas.get(citaId);
    return a ? Atencion.restaurar(a) : null;
  }
  async delPaciente(pacienteId: string, limite: number) {
    return [...this.filas.values()]
      .filter((a) => a.pacienteId === pacienteId)
      .sort((a, b) => b.fechaHora.getTime() - a.fechaHora.getTime())
      .slice(0, limite)
      .map((a) => Atencion.restaurar(a));
  }
}
