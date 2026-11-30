export type Rol = 'PACIENTE' | 'PERSONAL_SALUD' | 'ESPECIALISTA_GERESA' | 'ADMINISTRADOR';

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
}

export interface CitaResumen {
  citaId: string;
  codigo: string;
  especialidad: string;
  establecimiento: string;
  fechaHora: string;
  estado: string;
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
