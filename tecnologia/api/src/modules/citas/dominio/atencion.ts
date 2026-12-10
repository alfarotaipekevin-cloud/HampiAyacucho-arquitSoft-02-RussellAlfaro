import { DatosInvalidosError } from '../../../shared/dominio/errores';

/**
 * Spec 013 · Diagnósticos más frecuentes de consulta externa en la red (subconjunto de la CIE-10).
 * Es un catálogo cerrado para que el médico elija rápido y los informes sean comparables.
 */
export const CIE10: { codigo: string; descripcion: string }[] = [
  { codigo: 'A09', descripcion: 'Diarrea y gastroenteritis de presunto origen infeccioso' },
  { codigo: 'B82.9', descripcion: 'Parasitosis intestinal, sin otra especificación' },
  { codigo: 'D50.9', descripcion: 'Anemia por deficiencia de hierro' },
  { codigo: 'E11.9', descripcion: 'Diabetes mellitus tipo 2 sin complicaciones' },
  { codigo: 'E44.1', descripcion: 'Desnutrición proteico-calórica leve' },
  { codigo: 'E66.9', descripcion: 'Obesidad' },
  { codigo: 'H10.9', descripcion: 'Conjuntivitis' },
  { codigo: 'I10', descripcion: 'Hipertensión esencial (primaria)' },
  { codigo: 'J00', descripcion: 'Rinofaringitis aguda (resfriado común)' },
  { codigo: 'J02.9', descripcion: 'Faringitis aguda' },
  { codigo: 'J06.9', descripcion: 'Infección aguda de las vías respiratorias superiores' },
  { codigo: 'J18.9', descripcion: 'Neumonía' },
  { codigo: 'J45.9', descripcion: 'Asma' },
  { codigo: 'K02.9', descripcion: 'Caries dental' },
  { codigo: 'K29.7', descripcion: 'Gastritis' },
  { codigo: 'K59.0', descripcion: 'Estreñimiento' },
  { codigo: 'L30.9', descripcion: 'Dermatitis' },
  { codigo: 'M54.5', descripcion: 'Lumbago no especificado' },
  { codigo: 'N39.0', descripcion: 'Infección de vías urinarias' },
  { codigo: 'N76.0', descripcion: 'Vaginitis aguda' },
  { codigo: 'O26.9', descripcion: 'Complicación relacionada con el embarazo' },
  { codigo: 'R10.4', descripcion: 'Dolor abdominal' },
  { codigo: 'R50.9', descripcion: 'Fiebre' },
  { codigo: 'R51', descripcion: 'Cefalea' },
  { codigo: 'Z00.0', descripcion: 'Examen médico general' },
  { codigo: 'Z00.1', descripcion: 'Control de salud del niño' },
  { codigo: 'Z34.9', descripcion: 'Control de embarazo normal' },
];

/** Signos vitales del triaje. Todos son opcionales; si vienen, deben estar en un rango posible. */
export interface SignosVitales {
  presionSistolica?: number | null;
  presionDiastolica?: number | null;
  frecuenciaCardiaca?: number | null;
  temperatura?: number | null;
  saturacion?: number | null;
  pesoKg?: number | null;
  tallaCm?: number | null;
}

/** RM-07: rangos aceptados (fuera de ellos es casi seguro un error de tipeo). */
export const RANGOS_SIGNOS: Record<keyof SignosVitales, { min: number; max: number; nombre: string }> = {
  presionSistolica: { min: 60, max: 260, nombre: 'La presión sistólica' },
  presionDiastolica: { min: 30, max: 160, nombre: 'La presión diastólica' },
  frecuenciaCardiaca: { min: 30, max: 220, nombre: 'La frecuencia cardiaca' },
  temperatura: { min: 33, max: 43, nombre: 'La temperatura' },
  saturacion: { min: 50, max: 100, nombre: 'La saturación' },
  pesoKg: { min: 1, max: 300, nombre: 'El peso' },
  tallaCm: { min: 30, max: 230, nombre: 'La talla' },
};

export interface DatosAtencion {
  citaId: string;
  medicoId: string;
  medico: string;
  pacienteId: string;
  especialidadId: string;
  establecimientoId: string;
  /** Hora de la cita atendida. */
  fechaHora: Date;
  registradaEn: Date;
  motivo: string;
  signos: SignosVitales;
  diagnosticos: { codigo: string; descripcion: string }[];
  indicaciones: string;
  /** Días hasta el próximo control sugerido (null si no hace falta). */
  proximoControlDias: number | null;
}

export type EntradaAtencion = Pick<DatosAtencion, 'motivo' | 'signos' | 'indicaciones' | 'proximoControlDias'> & { diagnosticos: string[] };

function texto(valor: unknown, campo: string, max: number, obligatorio: boolean): string {
  if (valor === undefined || valor === null) valor = '';
  if (typeof valor !== 'string' || valor.trim().length > max || (obligatorio && !valor.trim())) {
    throw new DatosInvalidosError(`RM-06: ${campo} ${obligatorio ? 'es obligatorio' : 'es opcional'} (máximo ${max} caracteres)`);
  }
  return valor.trim();
}

/**
 * Spec 013 · Lo que el médico registra al atender: motivo, signos vitales, 1 a 3 diagnósticos CIE-10,
 * indicaciones y el próximo control. RM-06 y RM-07 se validan aquí.
 */
export class Atencion {
  private constructor(private readonly datos: DatosAtencion) {}

  static registrar(base: Omit<DatosAtencion, 'motivo' | 'signos' | 'diagnosticos' | 'indicaciones' | 'proximoControlDias'>, entrada: Record<string, unknown>): Atencion {
    const motivo = texto(entrada.motivo, 'El motivo de consulta', 300, true);
    const indicaciones = texto(entrada.indicaciones, 'Las indicaciones', 1000, true);

    const codigos = entrada.diagnosticos;
    if (!Array.isArray(codigos) || codigos.length < 1 || codigos.length > 3) {
      throw new DatosInvalidosError('RM-06: elige de 1 a 3 diagnósticos');
    }
    const diagnosticos = [...new Set(codigos)].map((codigo) => {
      const d = CIE10.find((x) => x.codigo === codigo);
      if (!d) throw new DatosInvalidosError(`RM-06: el diagnóstico ${String(codigo)} no está en el catálogo CIE-10`);
      return { ...d };
    });

    const signosEntrada = (entrada.signos ?? {}) as Record<string, unknown>;
    if (typeof signosEntrada !== 'object' || Array.isArray(signosEntrada)) throw new DatosInvalidosError('RM-07: signos debe ser un objeto');
    const signos: SignosVitales = {};
    for (const [clave, rango] of Object.entries(RANGOS_SIGNOS) as [keyof SignosVitales, typeof RANGOS_SIGNOS[keyof SignosVitales]][]) {
      const v = signosEntrada[clave];
      if (v === undefined || v === null || v === '') continue;
      if (typeof v !== 'number' || !Number.isFinite(v) || v < rango.min || v > rango.max) {
        throw new DatosInvalidosError(`RM-07: ${rango.nombre} debe estar entre ${rango.min} y ${rango.max}`);
      }
      signos[clave] = Math.round(v * 10) / 10;
    }
    if ((signos.presionSistolica == null) !== (signos.presionDiastolica == null)) {
      throw new DatosInvalidosError('RM-07: escribe la presión completa (sistólica y diastólica)');
    }
    if (signos.presionSistolica != null && signos.presionDiastolica! >= signos.presionSistolica) {
      throw new DatosInvalidosError('RM-07: la presión sistólica debe ser mayor que la diastólica');
    }

    const control = entrada.proximoControlDias;
    if (control !== undefined && control !== null && (!Number.isInteger(control) || (control as number) < 1 || (control as number) > 180)) {
      throw new DatosInvalidosError('RM-06: el próximo control es de 1 a 180 días');
    }
    return new Atencion({ ...base, motivo, signos, diagnosticos, indicaciones, proximoControlDias: (control as number | undefined) ?? null });
  }

  static restaurar(datos: DatosAtencion): Atencion {
    return new Atencion({ ...datos });
  }

  get citaId() { return this.datos.citaId; }
  get medicoId() { return this.datos.medicoId; }

  /** Índice de masa corporal, si hay peso y talla. */
  imc(): number | null {
    const { pesoKg, tallaCm } = this.datos.signos;
    if (!pesoKg || !tallaCm) return null;
    return Math.round((pesoKg / (tallaCm / 100) ** 2) * 10) / 10;
  }

  instantanea(): DatosAtencion {
    return { ...this.datos, signos: { ...this.datos.signos }, diagnosticos: this.datos.diagnosticos.map((d) => ({ ...d })) };
  }
}
