import { Dni } from '../../../shared/dominio/dni';

/** Puerto hacia la PIDE / RENIEC: confirma que el DNI sigue vigente antes de reservar. */
export interface ValidadorIdentidad {
  /** Lanza SERVICIO_IDENTIDAD_NO_DISPONIBLE si RENIEC no responde (RN-14). */
  esVigente(dni: Dni): Promise<boolean>;
}

export interface AvisoCita {
  celular: string;
  codigo: string;
  especialidad: string;
  establecimiento: string;
  fechaHora: Date;
  consultorio: string;
  /** Spec 008: el SMS avisa la nueva fecha de una cita reprogramada. */
  reprogramada?: boolean;
}

/** Puerto hacia el servicio de mensajería. Devuelve false si no se pudo enviar (RN-13). */
export interface Notificador {
  citaReservada(aviso: AvisoCita): Promise<boolean>;
  /** Spec 012 · RT-12: el médico ya no atiende a esa hora; el paciente debe elegir otro horario. */
  citaPorReprogramar(aviso: AvisoCita): Promise<boolean>;
}

/** Datos del paciente que Citas pide al módulo Identidad (sin leer sus tablas, P3). */
export interface DirectorioPacientes {
  obtener(pacienteId: string): Promise<{ nombreCompleto: string; celular: string }>;
  /** Spec 012 · RT-15: cuenta de PACIENTE con ese DNI (para dar un cupo en ventanilla), o null. */
  buscarPorDni(dni: string): Promise<{ id: string; nombreCompleto: string } | null>;
}

export interface GeneradorQR {
  /** Imagen PNG como data URL. */
  generar(contenido: string): Promise<string>;
}

