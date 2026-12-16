import { Especialidad, Establecimiento } from './catalogo';
import { Cita } from './cita';
import { Cupo } from './cupo';
import { Programacion } from './programacion';
import type { DatosCupo } from './cupo';
import { Medico } from './medico';
import { Ausencia, Bloqueo, Turno } from './turnos';
import { Atencion } from './atencion';

/** Puerto de lectura del catálogo de la red de salud. */
export interface RepositorioCatalogo {
  especialidades(): Promise<Especialidad[]>;
  especialidad(id: string): Promise<Especialidad | null>;
  /** Spec 010: todos los establecimientos de la red, por nombre. */
  establecimientos(): Promise<Establecimiento[]>;
  establecimiento(id: string): Promise<Establecimiento | null>;
  /** RN-08: solo los establecimientos que atienden esa especialidad. */
  establecimientosConEspecialidad(especialidadId: string): Promise<Establecimiento[]>;
  /** Spec 007: servicios (especialidades) que atiende un establecimiento. */
  especialidadesDelEstablecimiento(establecimientoId: string): Promise<Especialidad[]>;
}

/** Puerto de lectura de cupos. */
export interface RepositorioCupos {
  buscarPorId(id: string): Promise<Cupo | null>;
  /** Cupos DISPONIBLES con fechaHora en (desde, hasta), ordenados por hora. */
  disponibles(especialidadId: string, establecimientoId: string, desde: Date, hasta: Date): Promise<Cupo[]>;
}

/** Puerto de persistencia de citas. */
export interface RepositorioCitas {
  contarReservadas(pacienteId: string): Promise<number>;
  existeReservadaEnEspecialidadYDia(pacienteId: string, especialidadId: string, dia: string): Promise<boolean>;
  /**
   * Guarda la cita y ocupa su cupo en una sola operación atómica (RN-11):
   * si otro paciente ganó el cupo, lanza CUPO_NO_DISPONIBLE y no guarda nada.
   */
  guardarReserva(cita: Cita): Promise<void>;
  actualizar(cita: Cita): Promise<void>;
  /**
   * Spec 008 · RR-08: ocupa el nuevo cupo, libera el anterior y mueve la cita en una sola operación atómica.
   * Si otro paciente ganó el nuevo cupo, lanza CUPO_NO_DISPONIBLE y la cita sigue como estaba.
   */
  reprogramar(cita: Cita, cupoAnterior: Cupo): Promise<void>;
  buscarPorId(id: string): Promise<Cita | null>;
  delPaciente(pacienteId: string): Promise<Cita[]>;
  /** Spec 007 · RN-12: el QR lleva solo el código. */
  buscarPorCodigo(codigo: string): Promise<Cita | null>;
  /** Spec 007 · agenda: citas de un día ('AAAA-MM-DD') de un servicio en un establecimiento, por hora. */
  delDia(establecimientoId: string, especialidadId: string, dia: string): Promise<Cita[]>;
  /** Spec 013 · agenda del médico: citas de un día de los cupos de ese médico, por hora. */
  delMedico(medicoId: string, dia: string): Promise<Cita[]>;
}

/** Spec 007 · RA-01: en qué establecimiento trabaja cada persona del personal de salud. */
export interface RepositorioPersonal {
  establecimientoDe(dni: string): Promise<string | null>;
  /** Spec 010 · RAD-06: todas las asignaciones, para el panel del administrador. */
  asignaciones(): Promise<{ dni: string; establecimientoId: string }[]>;
  /** Spec 010 · RAD-06: asigna (o quita, con null) el establecimiento de una persona del personal. */
  asignar(dni: string, establecimientoId: string | null): Promise<void>;
}

/** Spec 010 · cifras de los cupos y citas de una programación (próximos 30 días). */
export interface UsoProgramacion {
  cuposLibres: number;
  citasReservadas: number;
}

/** Spec 010 · horarios de atención (programaciones) y sus cupos. */
export interface RepositorioProgramaciones {
  listar(establecimientoId?: string): Promise<Programacion[]>;
  buscarPorId(id: string): Promise<Programacion | null>;
  /**
   * RAD-09: guarda la programación y rehace sus cupos futuros en una sola operación atómica:
   * anula los cupos libres que ya no corresponden, crea (o reactiva) los del nuevo horario y
   * actualiza médico y consultorio. Las citas reservadas no se tocan. Devuelve el uso resultante.
   */
  guardar(programacion: Programacion, ahora: Date): Promise<UsoProgramacion>;
  uso(ids: string[], ahora: Date): Promise<Map<string, UsoProgramacion>>;
}

/** Spec 010 · RAD-01: cifras generales para el resumen del administrador. */
export interface ResumenCitasAdmin {
  hoy: { citas: number; porLlegar: number; enEspera: number; atendidas: number; canceladas: number };
  proximos7Dias: number;
  ocupacion: { establecimientoId: string; cupos: number; ocupados: number }[];
}

export interface RepositorioResumenAdmin {
  /** Citas de hoy y próximos 7 días; ocupación de cupos de los próximos 7 días por establecimiento. */
  resumen(hoy: string, ahora: Date): Promise<ResumenCitasAdmin>;
}

/** Spec 012 · cita que quedó sin médico (ausencia, bloqueo o cambio de turno) y debe reprogramarse. */
export interface CitaAfectada {
  citaId: string;
  pacienteId: string;
  codigo: string;
  fechaHora: Date;
  especialidadId: string;
  establecimientoId: string;
  consultorio: string;
}

export interface ResultadoSincronizacion {
  /** Cupos nuevos o reactivados. */
  ofrecidos: number;
  /** Cupos libres que se anularon. */
  anulados: number;
  /** Citas que quedaron por reprogramar en esta sincronización (RT-12). */
  afectadas: CitaAfectada[];
  /** Citas que vuelven a tener médico (p. ej. se anuló la ausencia). */
  restablecidas: number;
}

/** Spec 012 · médicos, rol de turnos, ausencias y bloqueos, y la sincronización de sus cupos. */
export interface RepositorioTurnos {
  medicos(filtro?: { establecimientoId?: string; especialidadId?: string }): Promise<Medico[]>;
  medico(id: string): Promise<Medico | null>;
  medicoPorDni(dni: string): Promise<Medico | null>;
  medicoPorCmp(cmp: string): Promise<Medico | null>;
  guardarMedico(medico: Medico): Promise<void>;
  /** Turnos de esos médicos entre dos días 'AAAA-MM-DD' (incluidos). */
  turnos(medicoIds: string[], desde: string, hasta: string): Promise<Turno[]>;
  guardarTurnos(turnos: Turno[]): Promise<void>;
  ausencias(medicoIds: string[]): Promise<Ausencia[]>;
  ausencia(id: string): Promise<Ausencia | null>;
  guardarAusencia(ausencia: Ausencia): Promise<void>;
  bloqueos(medicoIds: string[], desde: string, hasta: string): Promise<Bloqueo[]>;
  bloqueo(id: string): Promise<Bloqueo | null>;
  guardarBloqueo(bloqueo: Bloqueo): Promise<void>;
  /**
   * RT-11 y RT-12 en una sola operación atómica: deja los cupos futuros del médico en esos días
   * iguales a `deseados`. Crea o reactiva los que faltan, anula los libres que sobran,
   * suspende los ocupados que sobran (su cita queda por reprogramar) y restablece los que vuelven.
   */
  sincronizarCupos(medico: Medico, dias: string[], deseados: DatosCupo[], ahora: Date): Promise<ResultadoSincronizacion>;
}

/** Spec 013 · registro de la atención que hace el médico. */
export interface RepositorioAtenciones {
  /** Guarda la atención y marca la cita como ATENDIDA en una sola operación. */
  registrar(atencion: Atencion, cita: Cita): Promise<void>;
  deCita(citaId: string): Promise<Atencion | null>;
  /** Últimas atenciones del paciente, de la más reciente a la más antigua. */
  delPaciente(pacienteId: string, limite: number): Promise<Atencion[]>;
}
