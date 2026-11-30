import { DatosInvalidosError } from '../../../shared/dominio/errores';
import { diaEnLima, sumarDias } from '../../../shared/dominio/fecha-lima';
import { DatosCupo } from './cupo';

/** RN-06: los cupos se ofrecen hasta 30 días adelante. */
export const DIAS_DE_CUPOS = 31;

export interface DatosProgramacion {
  id: string;
  establecimientoId: string;
  especialidadId: string;
  medico: string;
  consultorio: string;
  /** 1 = lunes … 7 = domingo (ISO 8601). */
  dias: number[];
  horaInicio: string;
  horaFin: string;
  duracionMin: number;
  activa: boolean;
}

/** Lo que el administrador puede cambiar de una programación (RAD-08: no el establecimiento ni el servicio). */
export type CambiosProgramacion = Partial<Pick<DatosProgramacion, 'medico' | 'consultorio' | 'dias' | 'horaInicio' | 'horaFin' | 'duracionMin' | 'activa'>>;

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const minutosDe = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
const aHora = (minutos: number) => `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;

/** Día ISO (1 = lunes … 7 = domingo) de una fecha 'AAAA-MM-DD' de Lima. */
export const diaIsoDe = (dia: string) => {
  const d = new Date(`${dia}T12:00:00-05:00`).getUTCDay();
  return d === 0 ? 7 : d;
};

function texto(valor: unknown, campo: string, max: number): string {
  if (typeof valor !== 'string' || !valor.trim() || valor.trim().length > max) {
    throw new DatosInvalidosError(`RAD-07: ${campo} es obligatorio (máximo ${max} caracteres)`);
  }
  return valor.trim();
}

/**
 * Entidad (spec 010): horario de atención de un médico en un servicio de un establecimiento.
 * De ella salen los cupos: un cupo cada `duracionMin` minutos, de `horaInicio` a `horaFin`, en los días elegidos.
 */
export class Programacion {
  private constructor(private datos: DatosProgramacion) {}

  /** RAD-07: valida todos los campos antes de crear la programación. */
  static crear(datos: DatosProgramacion): Programacion {
    const p = new Programacion({ ...datos, dias: [...datos.dias] });
    p.validar();
    return p;
  }

  static restaurar(datos: DatosProgramacion): Programacion {
    return new Programacion({ ...datos, dias: [...datos.dias] });
  }

  get id() { return this.datos.id; }
  get establecimientoId() { return this.datos.establecimientoId; }
  get especialidadId() { return this.datos.especialidadId; }
  get activa() { return this.datos.activa; }

  /** RAD-08: aplica los cambios y vuelve a validar. */
  cambiar(cambios: CambiosProgramacion): void {
    const nuevos = { ...this.datos };
    for (const clave of ['medico', 'consultorio', 'dias', 'horaInicio', 'horaFin', 'duracionMin', 'activa'] as const) {
      if (cambios[clave] !== undefined) (nuevos as Record<string, unknown>)[clave] = cambios[clave];
    }
    const candidata = new Programacion(nuevos);
    candidata.validar();
    this.datos = candidata.datos;
  }

  private validar(): void {
    const d = this.datos;
    d.medico = texto(d.medico, 'El nombre del médico', 80);
    d.consultorio = texto(d.consultorio, 'El consultorio', 40);
    if (!Array.isArray(d.dias) || !d.dias.length || d.dias.some((n) => !Number.isInteger(n) || n < 1 || n > 7)) {
      throw new DatosInvalidosError('RAD-07: elige al menos un día de atención (1 = lunes … 7 = domingo)');
    }
    d.dias = [...new Set(d.dias)].sort((a, b) => a - b);
    if (typeof d.horaInicio !== 'string' || typeof d.horaFin !== 'string' || !HORA.test(d.horaInicio) || !HORA.test(d.horaFin)) {
      throw new DatosInvalidosError('RAD-07: las horas deben tener el formato HH:MM');
    }
    if (!Number.isInteger(d.duracionMin) || d.duracionMin < 10 || d.duracionMin > 60) {
      throw new DatosInvalidosError('RAD-07: cada cita dura entre 10 y 60 minutos');
    }
    if (minutosDe(d.horaFin) - minutosDe(d.horaInicio) < d.duracionMin) {
      throw new DatosInvalidosError('RAD-07: la hora de fin debe ser posterior al inicio y dejar espacio para al menos una cita');
    }
    if (typeof d.activa !== 'boolean') throw new DatosInvalidosError('RAD-07: activa debe ser verdadero o falso');
  }

  /** Horas de inicio de cada cupo del día, p. ej. 08:00, 08:20 … */
  horas(): string[] {
    const fin = minutosDe(this.datos.horaFin);
    const horas: string[] = [];
    for (let m = minutosDe(this.datos.horaInicio); m + this.datos.duracionMin <= fin; m += this.datos.duracionMin) horas.push(aHora(m));
    return horas;
  }

  /**
   * RAD-09: cupos del día de `desde` (completo) hasta 30 días después (RN-06).
   * Los ids son deterministas (programación + día + hora): volver a generarlos no duplica nada.
   */
  cuposDesde(desde: Date, estado: (i: number) => DatosCupo['estado'] = () => 'DISPONIBLE'): DatosCupo[] {
    if (!this.datos.activa) return [];
    const cupos: DatosCupo[] = [];
    const horas = this.horas();
    for (let n = 0; n < DIAS_DE_CUPOS; n++) {
      const dia = diaEnLima(sumarDias(desde, n));
      if (!this.datos.dias.includes(diaIsoDe(dia))) continue;
      horas.forEach((hora, i) => {
        const fechaHora = new Date(`${dia}T${hora}:00-05:00`);
        cupos.push({
          id: `${this.datos.id}-${dia.replaceAll('-', '')}-${hora.replace(':', '')}`,
          programacionId: this.datos.id,
          establecimientoId: this.datos.establecimientoId,
          especialidadId: this.datos.especialidadId,
          consultorio: this.datos.consultorio,
          medico: this.datos.medico,
          fechaHora,
          duracionMin: this.datos.duracionMin,
          estado: estado(i),
        });
      });
    }
    return cupos;
  }

  instantanea(): DatosProgramacion {
    return { ...this.datos, dias: [...this.datos.dias] };
  }
}
