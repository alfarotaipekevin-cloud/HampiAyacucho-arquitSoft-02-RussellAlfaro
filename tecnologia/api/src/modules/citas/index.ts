// API pública del módulo Citas.
export { crearModuloCitas, TARJETA_CITAS, TARJETA_ADMISION, TARJETA_AGENDA_MEDICO } from './citas.module';
export type { DependenciasCitas } from './citas.module';
export type { DatosCupo } from './dominio/cupo';
export type { Especialidad, Establecimiento } from './dominio/catalogo';
export type { ValidadorIdentidad, Notificador, AvisoCita, DirectorioPacientes, GeneradorQR } from './dominio/servicios-externos';
export { CatalogoMemoriaRepository, CuposMemoriaRepository, CitasMemoriaRepository, PersonalMemoriaRepository, ProgramacionesMemoriaRepository, ResumenAdminMemoria } from './infraestructura/memoria.repositories';
export { CatalogoPostgresRepository, CuposPostgresRepository, CitasPostgresRepository, PersonalPostgresRepository, ProgramacionesPostgresRepository, ResumenAdminPostgres, COLUMNAS_PROGRAMACION } from './infraestructura/postgres.repositories';
export { Programacion } from './dominio/programacion';
export type { DatosProgramacion } from './dominio/programacion';
export { PideValidadorAdapter, SmsNotificadorAdapter, QrPngAdapter, textoSmsCita } from './infraestructura/adaptadores';
export { TurnosMemoriaRepository, AtencionesMemoriaRepository } from './infraestructura/turnos-memoria.repository';
export { TurnosPostgresRepository, AtencionesPostgresRepository } from './infraestructura/turnos-postgres.repository';
export { PlanificadorAgenda } from './aplicacion/planificador-agenda';
export { Medico } from './dominio/medico';
export type { DatosMedico } from './dominio/medico';
export type { Turno, TipoTurno } from './dominio/turnos';
export { PdfFichaAdapter } from './infraestructura/pdf-ficha.adapter';
export type { ExportadorFicha, FichaCita } from './aplicacion/ficha-cita';
