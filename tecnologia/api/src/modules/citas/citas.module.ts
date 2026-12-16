import { RequestHandler, Router } from 'express';
import { Rol } from '../../shared/dominio/usuario-autenticado';
import { Reloj } from '../../shared/dominio/reloj';
import { CancelarCitaUseCase } from './aplicacion/cancelar-cita.use-case';
import { ConsultarDisponibilidadUseCase } from './aplicacion/consultar-disponibilidad.use-case';
import { ConsultarMisCitasUseCase } from './aplicacion/consultar-mis-citas.use-case';
import { ConstructorFicha, ExportadorFicha } from './aplicacion/ficha-cita';
import { ReservarCitaUseCase } from './aplicacion/reservar-cita.use-case';
import { ReprogramarCitaUseCase } from './aplicacion/reprogramar-cita.use-case';
import { RepositorioAtenciones, RepositorioCatalogo, RepositorioCitas, RepositorioCupos, RepositorioPersonal, RepositorioProgramaciones, RepositorioResumenAdmin, RepositorioTurnos } from './dominio/repositorios';
import { AgendaMedicoUseCase } from './aplicacion/agenda-medico.use-case';
import { CupoPresencialUseCase } from './aplicacion/cupo-presencial.use-case';
import { TurnosMedicosUseCase } from './aplicacion/turnos-medicos.use-case';
import { crearRutasTurnos } from './presentacion/turnos.routes';
import { AdministracionCitasUseCase } from './aplicacion/administracion-citas.use-case';
import { AdmisionUseCase } from './aplicacion/admision.use-case';
import { InformeCitasUseCase } from './aplicacion/informe-citas.use-case';
import { DirectorioPacientes, GeneradorQR, Notificador, ValidadorIdentidad } from './dominio/servicios-externos';
import { crearRutasCitas } from './presentacion/citas.routes';

export interface DependenciasCitas {
  catalogo: RepositorioCatalogo;
  cupos: RepositorioCupos;
  citas: RepositorioCitas;
  personal: RepositorioPersonal;
  programaciones: RepositorioProgramaciones;
  resumenAdmin: RepositorioResumenAdmin;
  /** Spec 012: médicos y rol de turnos. */
  turnos: RepositorioTurnos;
  /** Spec 013: atenciones registradas por el médico. */
  atenciones: RepositorioAtenciones;
  identidad: ValidadorIdentidad;
  notificador: Notificador;
  pacientes: DirectorioPacientes;
  qr: GeneradorQR;
  exportador: ExportadorFicha;
  reloj: Reloj;
  autenticar: RequestHandler;
  autorizarRol: (...roles: Rol[]) => RequestHandler;
}

/** Tarjeta del módulo en el portal (spec 003, RP-04). */
export const TARJETA_CITAS = {
  clave: 'citas',
  nombre: 'Citas',
  descripcion: 'Reserva y consulta tus citas',
  estado: 'ACTIVO' as const,
  ruta: '/citas',
  roles: ['PACIENTE'] as Rol[],
};

/** Spec 007: el personal de salud entra a la admisión con QR en vez de a "mis citas". */
export const TARJETA_ADMISION = {
  clave: 'admision',
  nombre: 'Admisión de citas',
  descripcion: 'Lee el QR, registra la llegada de los pacientes y revisa los informes de tu servicio',
  estado: 'ACTIVO' as const,
  ruta: '/admision',
  roles: ['PERSONAL_SALUD'] as Rol[],
};

/** Spec 013: el médico entra a su agenda y registra la atención. */
export const TARJETA_AGENDA_MEDICO = {
  clave: 'agenda-medico',
  nombre: 'Mi agenda',
  descripcion: 'Tus pacientes del día, el registro de la atención y tu rol de turnos',
  estado: 'ACTIVO' as const,
  ruta: '/medico',
  roles: ['MEDICO'] as Rol[],
};

/** Raíz de composición del módulo Citas: aquí se eligen las implementaciones concretas. */
export function crearModuloCitas(d: DependenciasCitas) {
  const ficha = new ConstructorFicha(d.catalogo, d.qr);
  const reservarCita = new ReservarCitaUseCase(d.citas, d.cupos, d.catalogo, d.identidad, d.notificador, d.pacientes, ficha, d.reloj);
  const rutasCitas = crearRutasCitas(
    {
      disponibilidad: new ConsultarDisponibilidadUseCase(d.catalogo, d.cupos, d.reloj),
      reservarCita,
      misCitas: new ConsultarMisCitasUseCase(d.citas, d.catalogo, d.pacientes, ficha, d.reloj, d.atenciones),
      cancelarCita: new CancelarCitaUseCase(d.citas, d.reloj),
      reprogramarCita: new ReprogramarCitaUseCase(d.citas, d.cupos, d.catalogo, d.notificador, d.pacientes, ficha, d.reloj),
      exportador: d.exportador,
      admision: new AdmisionUseCase(d.citas, d.catalogo, d.personal, d.pacientes, d.reloj),
      informe: new InformeCitasUseCase(d.citas, d.catalogo, d.personal, d.reloj),
      administracion: new AdministracionCitasUseCase(d.catalogo, d.programaciones, d.personal, d.resumenAdmin, d.reloj),
    },
    {
      autenticar: d.autenticar,
      soloPacientes: d.autorizarRol('PACIENTE'),
      verCatalogo: d.autorizarRol('PACIENTE', 'PERSONAL_SALUD'),
      soloPersonal: d.autorizarRol('PERSONAL_SALUD'),
      soloAdministrador: d.autorizarRol('ADMINISTRADOR'),
    },
  );
  const rutasTurnos = crearRutasTurnos(
    {
      turnos: new TurnosMedicosUseCase(d.turnos, d.catalogo, d.programaciones, d.pacientes, d.notificador, d.reloj),
      agendaMedico: new AgendaMedicoUseCase(d.turnos, d.citas, d.atenciones, d.catalogo, d.pacientes, d.reloj),
      presencial: new CupoPresencialUseCase(d.cupos, d.catalogo, d.personal, d.pacientes, reservarCita, d.reloj),
    },
    {
      autenticar: d.autenticar,
      soloAdministrador: d.autorizarRol('ADMINISTRADOR'),
      soloMedico: d.autorizarRol('MEDICO'),
      soloPersonal: d.autorizarRol('PERSONAL_SALUD'),
    },
  );
  // Las rutas de turnos van primero: así "/medico/…" o "/admision/presencial" no se leen como un id de cita.
  const rutas = Router();
  rutas.use(rutasTurnos, rutasCitas);
  return { rutas, tarjetas: [TARJETA_CITAS, TARJETA_ADMISION, TARJETA_AGENDA_MEDICO] };
}
