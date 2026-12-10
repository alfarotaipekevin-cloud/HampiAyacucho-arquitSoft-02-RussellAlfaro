import { ReglaNegocioError } from '../../../shared/dominio/errores';
import { diaEnLima } from '../../../shared/dominio/fecha-lima';
import { Especialidad, Establecimiento } from '../dominio/catalogo';
import { Cita, DatosCita } from '../dominio/cita';
import { Cupo, DatosCupo } from '../dominio/cupo';
import { EstadoCita } from '../dominio/estado-cita';
import { Programacion, DatosProgramacion, DIAS_DE_CUPOS } from '../dominio/programacion';
import {
  RepositorioCatalogo, RepositorioCitas, RepositorioCupos, RepositorioPersonal, RepositorioProgramaciones, RepositorioResumenAdmin, UsoProgramacion,
} from '../dominio/repositorios';
import { inicioDelDiaEnLima, sumarDias } from '../../../shared/dominio/fecha-lima';

// Implementaciones en memoria: pruebas rápidas y API sin base de datos (MODO_BD=memoria).
// Guardan copias para que nadie modifique el estado "persistido" sin pasar por el repositorio.

export class CatalogoMemoriaRepository implements RepositorioCatalogo {
  constructor(
    private readonly especialidadesBase: Especialidad[],
    private readonly establecimientosBase: Establecimiento[],
    /** Pares establecimiento-especialidad que se atienden (RN-08). */
    private readonly ofertas: { establecimientoId: string; especialidadId: string }[],
  ) {
    this.ofertas = ofertas.map((o) => ({ ...o }));
  }

  async establecimientos() {
    return [...this.establecimientosBase].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  /** Spec 010: una programación nueva habilita la oferta (RN-08). */
  agregarOferta(establecimientoId: string, especialidadId: string) {
    if (!this.ofertas.some((o) => o.establecimientoId === establecimientoId && o.especialidadId === especialidadId)) {
      this.ofertas.push({ establecimientoId, especialidadId });
    }
  }

  async especialidades() {
    return [...this.especialidadesBase].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  async especialidad(id: string) {
    return this.especialidadesBase.find((e) => e.id === id) ?? null;
  }

  async establecimiento(id: string) {
    return this.establecimientosBase.find((e) => e.id === id) ?? null;
  }

  async establecimientosConEspecialidad(especialidadId: string) {
    const ids = new Set(this.ofertas.filter((o) => o.especialidadId === especialidadId).map((o) => o.establecimientoId));
    return this.establecimientosBase.filter((e) => ids.has(e.id));
  }

  async especialidadesDelEstablecimiento(establecimientoId: string) {
    const ids = new Set(this.ofertas.filter((o) => o.establecimientoId === establecimientoId).map((o) => o.especialidadId));
    return (await this.especialidades()).filter((e) => ids.has(e.id));
  }
}

export class CuposMemoriaRepository implements RepositorioCupos {
  readonly filas = new Map<string, DatosCupo>();

  constructor(cupos: DatosCupo[] = []) {
    cupos.forEach((c) => this.filas.set(c.id, { ...c }));
  }

  async buscarPorId(id: string) {
    const fila = this.filas.get(id);
    return fila ? new Cupo({ ...fila }) : null;
  }

  async disponibles(especialidadId: string, establecimientoId: string, desde: Date, hasta: Date) {
    return [...this.filas.values()]
      .filter((c) => c.especialidadId === especialidadId && c.establecimientoId === establecimientoId
        && c.estado === 'DISPONIBLE' && c.fechaHora > desde && c.fechaHora < hasta)
      .sort((a, b) => a.fechaHora.getTime() - b.fechaHora.getTime())
      .map((c) => new Cupo({ ...c }));
  }
}

type FilaCita = Omit<DatosCita, 'cupo'> & { cupoId: string };

export class CitasMemoriaRepository implements RepositorioCitas {
  readonly filas = new Map<string, FilaCita>();

  constructor(private readonly cupos: CuposMemoriaRepository) {}

  async contarReservadas(pacienteId: string) {
    return [...this.filas.values()].filter((c) => c.pacienteId === pacienteId && c.estado === EstadoCita.RESERVADA).length;
  }

  async existeReservadaEnEspecialidadYDia(pacienteId: string, especialidadId: string, dia: string) {
    return [...this.filas.values()].some((c) => {
      const cupo = this.cupos.filas.get(c.cupoId)!;
      return c.pacienteId === pacienteId && c.estado === EstadoCita.RESERVADA
        && cupo.especialidadId === especialidadId && diaEnLima(cupo.fechaHora) === dia;
    });
  }

  /** Sin "await" entre la verificación y la escritura: en Node es atómico (RN-11). */
  async guardarReserva(cita: Cita) {
    const cupo = this.cupos.filas.get(cita.cupo.id);
    if (!cupo || cupo.estado !== 'DISPONIBLE') {
      throw new ReglaNegocioError('CUPO_NO_DISPONIBLE', 'RN-01: el cupo ya no está disponible');
    }
    cupo.estado = 'OCUPADO';
    this.filas.set(cita.id, this.aFila(cita));
  }

  async actualizar(cita: Cita) {
    this.filas.set(cita.id, this.aFila(cita));
    this.cupos.filas.set(cita.cupo.id, cita.cupo.instantanea());
  }

  /** Sin "await" entre las verificaciones y las escrituras: atómico en Node (RR-08). */
  async reprogramar(cita: Cita, cupoAnterior: Cupo) {
    const cupoAnteriorId = cupoAnterior.id;
    const nuevo = this.cupos.filas.get(cita.cupo.id);
    if (!nuevo || nuevo.estado !== 'DISPONIBLE') {
      throw new ReglaNegocioError('CUPO_NO_DISPONIBLE', 'RN-01: el cupo ya no está disponible');
    }
    const actual = this.filas.get(cita.id);
    if (!actual || actual.cupoId !== cupoAnteriorId || actual.estado !== EstadoCita.RESERVADA || actual.llegadaEn
      || (actual.reprogramaciones ?? 0) !== cita.reprogramaciones - 1) {
      throw new ReglaNegocioError('CITA_CAMBIADA', 'La cita cambió mientras la reprogramabas; vuelve a intentarlo');
    }
    nuevo.estado = 'OCUPADO';
    const anterior = this.cupos.filas.get(cupoAnteriorId);
    if (anterior) anterior.estado = anterior.suspendido ? 'ANULADO' : 'DISPONIBLE';
    this.filas.set(cita.id, this.aFila(cita));
  }

  async buscarPorId(id: string) {
    const fila = this.filas.get(id);
    return fila ? this.aCita(fila) : null;
  }

  async delPaciente(pacienteId: string) {
    return [...this.filas.values()].filter((c) => c.pacienteId === pacienteId).map((f) => this.aCita(f));
  }

  async buscarPorCodigo(codigo: string) {
    const fila = [...this.filas.values()].find((c) => c.codigo === codigo);
    return fila ? this.aCita(fila) : null;
  }

  async delDia(establecimientoId: string, especialidadId: string, dia: string) {
    return [...this.filas.values()]
      .map((f) => this.aCita(f))
      .filter((c) => c.cupo.establecimientoId === establecimientoId && c.cupo.especialidadId === especialidadId
        && diaEnLima(c.cupo.fechaHora) === dia)
      .sort((a, b) => a.cupo.fechaHora.getTime() - b.cupo.fechaHora.getTime());
  }

  async delMedico(medicoId: string, dia: string) {
    return [...this.filas.values()]
      .filter((f) => this.cupos.filas.get(f.cupoId)?.medicoId === medicoId)
      .map((f) => this.aCita(f))
      .filter((c) => diaEnLima(c.cupo.fechaHora) === dia)
      .sort((a, b) => a.cupo.fechaHora.getTime() - b.cupo.fechaHora.getTime());
  }

  private aFila(cita: Cita): FilaCita {
    return {
      id: cita.id, codigo: cita.codigo, pacienteId: cita.pacienteId, dniPaciente: cita.dniPaciente,
      cupoId: cita.cupo.id, estado: cita.estado, notificacion: cita.notificacion, creadaEn: cita.creadaEn,
      llegadaEn: cita.llegadaEn, reprogramaciones: cita.reprogramaciones, porReprogramar: cita.porReprogramar,
    };
  }

  private aCita({ cupoId, ...fila }: FilaCita) {
    return Cita.restaurar({ ...fila, cupo: new Cupo({ ...this.cupos.filas.get(cupoId)! }) });
  }
}

export class PersonalMemoriaRepository implements RepositorioPersonal {
  private readonly filas = new Map<string, string>();

  constructor(asignaciones: { dni: string; establecimientoId: string }[] = []) {
    asignaciones.forEach((a) => this.filas.set(a.dni, a.establecimientoId));
  }

  async establecimientoDe(dni: string) {
    return this.filas.get(dni) ?? null;
  }

  async asignaciones() {
    return [...this.filas].map(([dni, establecimientoId]) => ({ dni, establecimientoId }));
  }

  async asignar(dni: string, establecimientoId: string | null) {
    if (establecimientoId) this.filas.set(dni, establecimientoId);
    else this.filas.delete(dni);
  }
}

/** Spec 010 · programaciones en memoria; generan y anulan cupos en el mismo CuposMemoriaRepository. */
export class ProgramacionesMemoriaRepository implements RepositorioProgramaciones {
  private readonly filas = new Map<string, DatosProgramacion>();

  constructor(
    programaciones: DatosProgramacion[],
    private readonly cupos: CuposMemoriaRepository,
    private readonly citas: CitasMemoriaRepository,
    private readonly catalogo: CatalogoMemoriaRepository,
  ) {
    programaciones.forEach((p) => this.filas.set(p.id, { ...p, dias: [...p.dias] }));
  }

  async listar(establecimientoId?: string) {
    return [...this.filas.values()]
      .filter((p) => !establecimientoId || p.establecimientoId === establecimientoId)
      .map((p) => Programacion.restaurar(p));
  }

  async buscarPorId(id: string) {
    const p = this.filas.get(id);
    return p ? Programacion.restaurar(p) : null;
  }

  /** Sin "await" entre lecturas y escrituras: atómico en Node (RAD-09). */
  async guardar(programacion: Programacion, ahora: Date) {
    const p = programacion.instantanea();
    this.filas.set(p.id, p);
    this.catalogo.agregarOferta(p.establecimientoId, p.especialidadId);
    const nuevos = new Map(programacion.cuposDesde(ahora).map((c) => [c.id, c]));
    for (const c of this.cupos.filas.values()) {
      if (c.programacionId !== p.id || c.fechaHora <= ahora) continue;
      c.medico = p.medico;
      c.consultorio = p.consultorio;
      if (c.estado === 'DISPONIBLE' && !nuevos.has(c.id)) c.estado = 'ANULADO';
      if (c.estado === 'ANULADO' && nuevos.has(c.id)) c.estado = 'DISPONIBLE';
    }
    for (const c of nuevos.values()) if (!this.cupos.filas.has(c.id)) this.cupos.filas.set(c.id, { ...c });
    return (await this.uso([p.id], ahora)).get(p.id)!;
  }

  async uso(ids: string[], ahora: Date) {
    const hasta = sumarDias(ahora, DIAS_DE_CUPOS);
    const uso = new Map<string, UsoProgramacion>(ids.map((id) => [id, { cuposLibres: 0, citasReservadas: 0 }]));
    for (const c of this.cupos.filas.values()) {
      const u = c.programacionId ? uso.get(c.programacionId) : undefined;
      if (u && c.estado === 'DISPONIBLE' && c.fechaHora > ahora && c.fechaHora < hasta) u.cuposLibres++;
    }
    for (const cita of this.citas.filas.values()) {
      const cupo = this.cupos.filas.get(cita.cupoId);
      const u = cupo?.programacionId ? uso.get(cupo.programacionId) : undefined;
      if (u && cita.estado === EstadoCita.RESERVADA && cupo!.fechaHora > ahora) u.citasReservadas++;
    }
    return uso;
  }
}

/** Spec 010 · RAD-01: cifras del resumen calculadas sobre los repositorios en memoria. */
export class ResumenAdminMemoria implements RepositorioResumenAdmin {
  constructor(private readonly cupos: CuposMemoriaRepository, private readonly citas: CitasMemoriaRepository) {}

  async resumen(hoy: string, ahora: Date) {
    const inicio = inicioDelDiaEnLima(hoy);
    const fin7 = sumarDias(inicio, 7);
    const r = { hoy: { citas: 0, porLlegar: 0, enEspera: 0, atendidas: 0, canceladas: 0 }, proximos7Dias: 0, ocupacion: [] as { establecimientoId: string; cupos: number; ocupados: number }[] };
    for (const cita of this.citas.filas.values()) {
      const cupo = this.cupos.filas.get(cita.cupoId)!;
      if (diaEnLima(cupo.fechaHora) === hoy) {
        if (cita.estado === EstadoCita.CANCELADA) r.hoy.canceladas++;
        else {
          r.hoy.citas++;
          if (cita.estado === EstadoCita.ATENDIDA) r.hoy.atendidas++;
          else if (cita.estado === EstadoCita.RESERVADA && cita.llegadaEn) r.hoy.enEspera++;
          else if (cita.estado === EstadoCita.RESERVADA) r.hoy.porLlegar++;
        }
      }
      if (cita.estado === EstadoCita.RESERVADA && cupo.fechaHora >= ahora && cupo.fechaHora < fin7) r.proximos7Dias++;
    }
    const porEst = new Map<string, { establecimientoId: string; cupos: number; ocupados: number }>();
    for (const c of this.cupos.filas.values()) {
      if (c.estado === 'ANULADO' || c.fechaHora < inicio || c.fechaHora >= fin7) continue;
      const e = porEst.get(c.establecimientoId) ?? { establecimientoId: c.establecimientoId, cupos: 0, ocupados: 0 };
      e.cupos++;
      if (c.estado === 'OCUPADO') e.ocupados++;
      porEst.set(c.establecimientoId, e);
    }
    r.ocupacion = [...porEst.values()];
    return r;
  }
}
