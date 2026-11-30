import { randomBytes } from 'node:crypto';
import { Dni } from '../../../shared/dominio/dni';
import { DatosInvalidosError, NoEncontradoError } from '../../../shared/dominio/errores';
import { diaEnLima } from '../../../shared/dominio/fecha-lima';
import { Reloj } from '../../../shared/dominio/reloj';
import { CambiosProgramacion, Programacion } from '../dominio/programacion';
import { RepositorioCatalogo, RepositorioPersonal, RepositorioProgramaciones, RepositorioResumenAdmin, UsoProgramacion } from '../dominio/repositorios';

const DIAS_SEMANA = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

/** Lee del cuerpo solo los campos editables, para que nadie cambie el id, el establecimiento o el servicio (RAD-08). */
function cambiosDe(cuerpo: Record<string, unknown>): CambiosProgramacion {
  const cambios: CambiosProgramacion = {};
  if (cuerpo.medico !== undefined) cambios.medico = cuerpo.medico as string;
  if (cuerpo.consultorio !== undefined) cambios.consultorio = cuerpo.consultorio as string;
  if (cuerpo.dias !== undefined) cambios.dias = cuerpo.dias as number[];
  if (cuerpo.horaInicio !== undefined) cambios.horaInicio = cuerpo.horaInicio as string;
  if (cuerpo.horaFin !== undefined) cambios.horaFin = cuerpo.horaFin as string;
  if (cuerpo.duracionMin !== undefined) cambios.duracionMin = cuerpo.duracionMin as number;
  if (cuerpo.activa !== undefined) cambios.activa = cuerpo.activa as boolean;
  return cambios;
}

/**
 * Spec 010 · lado Citas del rol ADMINISTRADOR: resumen de citas y cupos (RAD-01),
 * establecimiento del personal (RAD-06) y médicos y horarios (RAD-07 a RAD-10).
 */
export class AdministracionCitasUseCase {
  constructor(
    private readonly catalogo: RepositorioCatalogo,
    private readonly programaciones: RepositorioProgramaciones,
    private readonly personal: RepositorioPersonal,
    private readonly resumenes: RepositorioResumenAdmin,
    private readonly reloj: Reloj,
  ) {}

  async catalogoCompleto() {
    const [especialidades, establecimientos] = await Promise.all([this.catalogo.especialidades(), this.catalogo.establecimientos()]);
    return {
      especialidades,
      establecimientos: establecimientos.map((e) => ({ id: e.id, nombre: e.nombre, nombreCorto: e.nombreCorto, nivel: e.nivel, provincia: e.provincia })),
    };
  }

  /** RAD-01: citas de hoy, de los próximos 7 días, ocupación por establecimiento y horarios activos. */
  async resumen() {
    const ahora = this.reloj.ahora();
    const [r, establecimientos, programaciones] = await Promise.all([
      this.resumenes.resumen(diaEnLima(ahora), ahora), this.catalogo.establecimientos(), this.programaciones.listar(),
    ]);
    const activas = programaciones.filter((p) => p.activa).map((p) => p.instantanea());
    return {
      hoy: r.hoy,
      proximos7Dias: r.proximos7Dias,
      horariosActivos: activas.length,
      medicos: new Set(activas.map((p) => p.medico)).size,
      ocupacion: establecimientos.map((e) => {
        const o = r.ocupacion.find((x) => x.establecimientoId === e.id) ?? { cupos: 0, ocupados: 0 };
        return {
          establecimiento: { id: e.id, nombre: e.nombreCorto },
          cupos: o.cupos,
          ocupados: o.ocupados,
          porcentaje: o.cupos ? Math.round((o.ocupados / o.cupos) * 100) : 0,
        };
      }),
    };
  }

  async listarPersonal() {
    return this.personal.asignaciones();
  }

  /** RAD-06: asigna el establecimiento donde trabaja una persona del personal de salud (null lo quita). */
  async asignarPersonal(dniEntrada: unknown, establecimientoId: unknown) {
    const dni = new Dni(dniEntrada).valor;
    if (establecimientoId !== null) {
      if (typeof establecimientoId !== 'string' || !(await this.catalogo.establecimiento(establecimientoId))) {
        throw new NoEncontradoError('ESTABLECIMIENTO_NO_EXISTE', 'El establecimiento no existe');
      }
    }
    await this.personal.asignar(dni, establecimientoId as string | null);
    return { dni, establecimientoId: establecimientoId as string | null };
  }

  /** RAD-10: horarios con nombres legibles y lo que tienen por delante (cupos libres y citas reservadas). */
  async listarProgramaciones(establecimientoId?: unknown) {
    const filtro = typeof establecimientoId === 'string' && establecimientoId ? establecimientoId : undefined;
    const lista = await this.programaciones.listar(filtro);
    const uso = await this.programaciones.uso(lista.map((p) => p.id), this.reloj.ahora());
    const vistas = await Promise.all(lista.map((p) => this.vista(p, uso.get(p.id)!)));
    return vistas.sort((a, b) => a.establecimiento.nombre.localeCompare(b.establecimiento.nombre, 'es')
      || a.especialidad.nombre.localeCompare(b.especialidad.nombre, 'es') || a.medico.localeCompare(b.medico, 'es'));
  }

  /** RAD-07 y RAD-09: crea un horario y genera sus cupos de los próximos 30 días. */
  async crearProgramacion(cuerpo: Record<string, unknown>) {
    const { establecimientoId, especialidadId } = cuerpo;
    if (typeof establecimientoId !== 'string' || !(await this.catalogo.establecimiento(establecimientoId))) {
      throw new NoEncontradoError('ESTABLECIMIENTO_NO_EXISTE', 'El establecimiento no existe');
    }
    if (typeof especialidadId !== 'string' || !(await this.catalogo.especialidad(especialidadId))) {
      throw new NoEncontradoError('ESPECIALIDAD_NO_EXISTE', 'La especialidad no existe');
    }
    const programacion = Programacion.crear({
      id: `${establecimientoId}-${especialidadId}-${randomBytes(3).toString('hex')}`,
      establecimientoId,
      especialidadId,
      medico: cuerpo.medico as string,
      consultorio: cuerpo.consultorio as string,
      dias: cuerpo.dias as number[],
      horaInicio: cuerpo.horaInicio as string,
      horaFin: cuerpo.horaFin as string,
      duracionMin: cuerpo.duracionMin as number,
      activa: true,
    });
    const uso = await this.programaciones.guardar(programacion, this.reloj.ahora());
    return this.vista(programacion, uso);
  }

  /** RAD-08 y RAD-09: cambia médico, consultorio, días, horas, duración o la activa/desactiva. */
  async cambiarProgramacion(id: string, cuerpo: Record<string, unknown>) {
    const programacion = await this.programaciones.buscarPorId(id);
    if (!programacion) throw new NoEncontradoError('PROGRAMACION_NO_EXISTE', 'El horario no existe');
    const cambios = cambiosDe(cuerpo);
    if (!Object.keys(cambios).length) throw new DatosInvalidosError('No hay cambios que guardar');
    programacion.cambiar(cambios);
    const uso = await this.programaciones.guardar(programacion, this.reloj.ahora());
    return this.vista(programacion, uso);
  }

  private async vista(p: Programacion, uso: UsoProgramacion) {
    const d = p.instantanea();
    const [establecimiento, especialidad] = await Promise.all([this.catalogo.establecimiento(d.establecimientoId), this.catalogo.especialidad(d.especialidadId)]);
    return {
      id: d.id,
      establecimiento: { id: d.establecimientoId, nombre: establecimiento?.nombreCorto ?? d.establecimientoId },
      especialidad: { id: d.especialidadId, nombre: especialidad?.nombre ?? d.especialidadId },
      medico: d.medico,
      consultorio: d.consultorio,
      dias: d.dias,
      diasTexto: d.dias.map((n) => DIAS_SEMANA[n]).join(', '),
      horaInicio: d.horaInicio,
      horaFin: d.horaFin,
      duracionMin: d.duracionMin,
      cuposPorDia: p.horas().length,
      activa: d.activa,
      cuposLibres: uso.cuposLibres,
      citasReservadas: uso.citasReservadas,
    };
  }
}
