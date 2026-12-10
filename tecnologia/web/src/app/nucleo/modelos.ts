export type Rol = 'PACIENTE' | 'PERSONAL_SALUD' | 'ESPECIALISTA_GERESA' | 'ADMINISTRADOR' | 'MEDICO';

/** Lo que devuelve POST /identidad/sesion: `expiraEn` son segundos de vigencia del token. */
export interface Sesion {
  token: string;
  expiraEn: number;
  usuario: { id: string; nombre: string; rol: Rol };
}

/** Sesión ya guardada en el navegador, con el vencimiento como fecha absoluta. */
export interface SesionGuardada extends Sesion {
  venceEn: string;
}

export interface Perfil {
  id: string;
  dni: string;
  nombreCompleto: string;
  celular: string;
  correo?: string | null;
  rol: Rol;
}

/** GET /portal/modulos devuelve el usuario y sus tarjetas. */
export interface RespuestaPortal {
  usuario: { nombre: string; rol: Rol };
  modulos: TarjetaModulo[];
}

export interface TarjetaModulo {
  clave: string;
  nombre: string;
  descripcion: string;
  estado: 'ACTIVO' | 'PROXIMAMENTE';
  ruta: string | null;
}

export interface Especialidad {
  id: string;
  nombre: string;
}
export interface Establecimiento {
  id: string;
  nombre: string;
  nivel: string;
  provincia: string;
  direccion: string;
}

export interface Cupo {
  id: string;
  fechaHora: string;
  consultorio: string;
  medico: string;
}

export interface Ficha {
  citaId: string;
  codigo: string;
  estado: string;
  paciente: string;
  especialidad: string;
  establecimiento: string;
  consultorio: string;
  medico: string;
  fechaHora: string;
  qr: string;
  notificacion: 'ENVIADA' | 'PENDIENTE';
  /** Spec 008 */
  especialidadId: string;
  establecimientoId: string;
  reprogramacionesRestantes: number;
  /** Spec 012 · RT-12: el médico ya no atiende en ese horario; hay que elegir otro. */
  porReprogramar?: boolean;
  /** Spec 013 · RM-10: lo que el médico registró al atender. */
  atencion?: Pick<AtencionRegistrada, 'motivo' | 'signos' | 'imc' | 'diagnosticos' | 'indicaciones' | 'proximoControlDias' | 'medico'>;
}

export interface CitaResumen {
  citaId: string;
  codigo: string;
  especialidad: string;
  establecimiento: string;
  fechaHora: string;
  estado: string;
  porReprogramar?: boolean;
}

/** Spec 007 · Admisión con QR */
export type EstadoAdmision = 'POR_LLEGAR' | 'EN_ESPERA' | 'ATENDIDA' | 'NO_LLEGO' | 'CANCELADA';

export interface ServiciosAdmision {
  establecimiento: { id: string; nombre: string };
  especialidades: Especialidad[];
}

export interface CitaAgenda {
  citaId: string;
  codigo: string;
  fechaHora: string;
  paciente: string;
  dni: string;
  consultorio: string;
  medico: string;
  estado: string;
  estadoAdmision: EstadoAdmision;
  llegadaEn: string | null;
}

export interface AgendaDia {
  fecha: string;
  /** RA-06: otro día que no es hoy; solo se consulta. */
  soloConsulta?: boolean;
  resumen: { porLlegar: number; enEspera: number; atendidas: number; noLlegaron: number };
  citas: CitaAgenda[];
}

/** RA-06: un día de la tira de días de la admisión. */
export interface DiaAgenda {
  fecha: string;
  hoy: boolean;
  citas: number;
}

export interface LecturaQr extends CitaAgenda {
  especialidad: string;
  especialidadId: string;
  establecimiento: string;
  puedeRegistrarLlegada: boolean;
  motivo: string | null;
}

/** Spec 009 · informe de citas de un servicio: solo cifras, sin datos de pacientes (RI-03). */
export interface ConteoCitas {
  citas: number;
  atendidas: number;
  noLlegaron: number;
  enEspera: number;
  porLlegar: number;
  canceladas: number;
}

export interface InformeCitas {
  establecimiento: { id: string; nombre: string };
  servicio: { id: string; nombre: string };
  desde: string;
  hasta: string;
  generadoEn: string;
  totales: ConteoCitas & { reprogramadas: number };
  asistencia: number | null;
  horaPico: { hora: string; citas: number } | null;
  porDia: (ConteoCitas & { fecha: string })[];
  porHora: { hora: string; citas: number }[];
}

// ===== Spec 010 · Administración =====
export interface ResumenCuentas {
  porRol: Record<Rol, number>;
  bloqueadas: number;
  desactivadas: number;
}

export interface ResumenCitasAdmin {
  hoy: { citas: number; porLlegar: number; enEspera: number; atendidas: number; canceladas: number };
  proximos7Dias: number;
  horariosActivos: number;
  medicos: number;
  ocupacion: { establecimiento: { id: string; nombre: string }; cupos: number; ocupados: number; porcentaje: number }[];
}

export interface UsuarioAdmin {
  id: string;
  dni: string;
  nombreCompleto: string;
  rol: Rol;
  celular: string;
  correo: string | null;
  activo: boolean;
  bloqueada: boolean;
}

export interface NuevaCuenta {
  dni: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  celular: string;
  correo: string;
  rol: Rol;
  contrasena: string;
}

export interface EstablecimientoAdmin {
  id: string;
  nombre: string;
  nombreCorto: string;
  nivel: string;
  provincia: string;
}

export interface CatalogoAdmin {
  especialidades: Especialidad[];
  establecimientos: EstablecimientoAdmin[];
}

export interface Programacion {
  id: string;
  establecimiento: { id: string; nombre: string };
  especialidad: { id: string; nombre: string };
  medico: string;
  consultorio: string;
  dias: number[];
  diasTexto: string;
  horaInicio: string;
  horaFin: string;
  duracionMin: number;
  cuposPorDia: number;
  activa: boolean;
  cuposLibres: number;
  citasReservadas: number;
}

export interface DatosProgramacion {
  establecimientoId?: string;
  especialidadId?: string;
  medico?: string;
  consultorio?: string;
  dias?: number[];
  horaInicio?: string;
  horaFin?: string;
  duracionMin?: number;
  activa?: boolean;
}

// ===== Spec 012 · Turnos de médicos =====
export type TipoTurno = 'M' | 'T' | 'GD' | 'GN' | 'L';
export type TipoAusencia = 'VACACIONES' | 'LICENCIA' | 'CAPACITACION' | 'OTRO';
export type CanalCupo = 'WEB' | 'ADMISION' | 'REFERENCIA';

export interface MedicoAdmin {
  id: string;
  cmp: string;
  nombres: string;
  dni: string | null;
  establecimientoId: string;
  especialidadId: string;
  consultorio: string;
  duracionMin: number;
  activo: boolean;
  establecimiento: string;
  especialidad: string;
}

export interface DefinicionesTurnos {
  turnos: { tipo: TipoTurno; nombre: string; inicio: string; fin: string; horas: number; consulta: boolean }[];
  tiposAusencia: TipoAusencia[];
  canales: { canal: CanalCupo; porCada10: number }[];
  topeHorasMes: number;
}

export interface AusenciaMedico { id: string; medicoId: string; tipo: TipoAusencia; desde: string; hasta: string; motivo: string; anulada: boolean }
export interface BloqueoMedico { id: string; medicoId: string; dia: string; horaInicio: string; horaFin: string; motivo: string; anulado: boolean }

export interface RolMensual {
  mes: string;
  hoy: string;
  dias: { dia: string; numero: number; diaSemana: string; domingo: boolean; pasado: boolean }[];
  medicos: {
    medico: MedicoAdmin;
    horas: number;
    turnos: Partial<Record<string, TipoTurno>>;
    ausencias: AusenciaMedico[];
    ausente: Partial<Record<string, TipoAusencia>>;
    bloqueos: BloqueoMedico[];
  }[];
}

export interface ResultadoSincronizacion {
  cuposOfrecidos: number;
  cuposAnulados: number;
  citasAfectadas: number;
  citasRestablecidas: number;
  avisosEnviados: number;
}

export interface CupoPresencial { id: string; fechaHora: string; consultorio: string; medico: string; canal: CanalCupo }

// ===== Spec 013 · Rol MÉDICO =====
export type EstadoAgendaMedico = 'POR_LLEGAR' | 'EN_ESPERA' | 'ATENDIDA' | 'NO_ASISTIO' | 'NO_LLEGO';

export interface CitaAgendaMedico {
  citaId: string;
  codigo: string;
  fechaHora: string;
  paciente: string;
  dni: string;
  canal: CanalCupo;
  estado: string;
  estadoAgenda: EstadoAgendaMedico;
  llegadaEn: string | null;
  porReprogramar: boolean;
}

export interface AgendaMedico {
  medico: { id: string; nombres: string; cmp: string; consultorio: string; duracionMin: number; establecimiento: string; especialidad: string };
  fecha: string;
  hoy: boolean;
  turno: { tipo: TipoTurno; nombre: string; inicio: string; fin: string; consulta: boolean } | null;
  ausencia: { tipo: TipoAusencia; desde: string; hasta: string } | null;
  bloqueos: { horaInicio: string; horaFin: string; motivo: string }[];
  resumen: { citas: number; porLlegar: number; enEspera: number; atendidas: number; noAsistieron: number };
  citas: CitaAgendaMedico[];
}

export interface SignosVitales {
  presionSistolica?: number | null;
  presionDiastolica?: number | null;
  frecuenciaCardiaca?: number | null;
  temperatura?: number | null;
  saturacion?: number | null;
  pesoKg?: number | null;
  tallaCm?: number | null;
}

export interface Diagnostico { codigo: string; descripcion: string }

export interface AtencionRegistrada {
  citaId: string;
  fechaHora: string;
  medico: string;
  especialidad: string;
  establecimiento: string;
  motivo: string;
  signos: SignosVitales;
  imc: number | null;
  diagnosticos: Diagnostico[];
  indicaciones: string;
  proximoControlDias: number | null;
}

export interface FichaAtencion {
  cita: CitaAgendaMedico;
  atencion: AtencionRegistrada | null;
  historial: AtencionRegistrada[];
  cie10: Diagnostico[];
}

export interface NuevaAtencion {
  motivo: string;
  signos: SignosVitales;
  diagnosticos: string[];
  indicaciones: string;
  proximoControlDias: number | null;
}

export interface RolDelMedico { mes: string; horas: number; dias: { dia: string; turno: TipoTurno | null; ausencia: TipoAusencia | null }[] }
