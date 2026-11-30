import { RequestHandler } from 'express';
import { Rol } from '../../shared/dominio/usuario-autenticado';
import { Reloj } from '../../shared/dominio/reloj';
import { CancelarCitaUseCase } from './aplicacion/cancelar-cita.use-case';
import { ConsultarDisponibilidadUseCase } from './aplicacion/consultar-disponibilidad.use-case';
import { ConsultarMisCitasUseCase } from './aplicacion/consultar-mis-citas.use-case';
import { ConstructorFicha, ExportadorFicha } from './aplicacion/ficha-cita';
import { ReservarCitaUseCase } from './aplicacion/reservar-cita.use-case';
import { ReprogramarCitaUseCase } from './aplicacion/reprogramar-cita.use-case';
import { RepositorioCatalogo, RepositorioCitas, RepositorioCupos, RepositorioPersonal, RepositorioProgramaciones, RepositorioResumenAdmin } from './dominio/repositorios';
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

/** Raíz de composición del módulo Citas: aquí se eligen las implementaciones concretas. */
export function crearModuloCitas(d: DependenciasCitas) {
  const ficha = new ConstructorFicha(d.catalogo, d.qr);
  const rutas = crearRutasCitas(
    {
      disponibilidad: new ConsultarDisponibilidadUseCase(d.catalogo, d.cupos, d.reloj),
      reservarCita: new ReservarCitaUseCase(d.citas, d.cupos, d.catalogo, d.identidad, d.notificador, d.pacientes, ficha, d.reloj),
      misCitas: new ConsultarMisCitasUseCase(d.citas, d.catalogo, d.pacientes, ficha, d.reloj),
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
  return { rutas, tarjetas: [TARJETA_CITAS, TARJETA_ADMISION] };
}
