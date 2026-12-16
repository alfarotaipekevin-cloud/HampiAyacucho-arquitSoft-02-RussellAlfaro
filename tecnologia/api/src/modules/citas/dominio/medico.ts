import { DatosInvalidosError } from '../../../shared/dominio/errores';

/** Spec 012 · RT-01: médico de la red, con su colegiatura (CMP) y el servicio donde pasa consulta. */
export interface DatosMedico {
  id: string;
  /** Número del Colegio Médico del Perú: 4 a 6 dígitos. */
  cmp: string;
  nombres: string;
  /** DNI de su cuenta con rol MEDICO (spec 013); null si todavía no tiene cuenta. */
  dni: string | null;
  establecimientoId: string;
  especialidadId: string;
  consultorio: string;
  /** Minutos de cada cita en consulta externa (10 a 60). */
  duracionMin: number;
  activo: boolean;
}

/** Lo que el administrador puede cambiar de un médico (no el establecimiento ni el servicio). */
export type CambiosMedico = Partial<Pick<DatosMedico, 'cmp' | 'nombres' | 'dni' | 'consultorio' | 'duracionMin' | 'activo'>>;

const CMP = /^\d{4,6}$/;
const DNI = /^\d{8}$/;

function texto(valor: unknown, campo: string, max: number): string {
  if (typeof valor !== 'string' || !valor.trim() || valor.trim().length > max) {
    throw new DatosInvalidosError(`RT-01: ${campo} es obligatorio (máximo ${max} caracteres)`);
  }
  return valor.trim();
}

export class Medico {
  private constructor(private datos: DatosMedico) {}

  static crear(datos: DatosMedico): Medico {
    const m = new Medico({ ...datos });
    m.validar();
    return m;
  }

  static restaurar(datos: DatosMedico): Medico {
    return new Medico({ ...datos });
  }

  get id() { return this.datos.id; }
  get cmp() { return this.datos.cmp; }
  get nombres() { return this.datos.nombres; }
  get dni() { return this.datos.dni; }
  get establecimientoId() { return this.datos.establecimientoId; }
  get especialidadId() { return this.datos.especialidadId; }
  get consultorio() { return this.datos.consultorio; }
  get duracionMin() { return this.datos.duracionMin; }
  get activo() { return this.datos.activo; }

  cambiar(cambios: CambiosMedico): void {
    const candidata = new Medico({ ...this.datos });
    for (const clave of ['cmp', 'nombres', 'dni', 'consultorio', 'duracionMin', 'activo'] as const) {
      if (cambios[clave] !== undefined) (candidata.datos as unknown as Record<string, unknown>)[clave] = cambios[clave];
    }
    candidata.validar();
    this.datos = candidata.datos;
  }

  private validar(): void {
    const d = this.datos;
    if (typeof d.cmp !== 'string' || !CMP.test(d.cmp.trim())) throw new DatosInvalidosError('RT-01: el CMP tiene de 4 a 6 dígitos');
    d.cmp = d.cmp.trim();
    d.nombres = texto(d.nombres, 'El nombre del médico', 80);
    d.consultorio = texto(d.consultorio, 'El consultorio', 40);
    if (d.dni === '' || d.dni === undefined) d.dni = null;
    if (d.dni !== null && (typeof d.dni !== 'string' || !DNI.test(d.dni))) throw new DatosInvalidosError('RT-01: el DNI tiene 8 dígitos');
    if (!Number.isInteger(d.duracionMin) || d.duracionMin < 10 || d.duracionMin > 60) {
      throw new DatosInvalidosError('RT-01: cada cita dura entre 10 y 60 minutos');
    }
    if (typeof d.activo !== 'boolean') throw new DatosInvalidosError('RT-01: activo debe ser verdadero o falso');
  }

  instantanea(): DatosMedico {
    return { ...this.datos };
  }
}
