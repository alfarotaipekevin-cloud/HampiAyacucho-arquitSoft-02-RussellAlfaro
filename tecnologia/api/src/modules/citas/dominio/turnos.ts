import { DatosInvalidosError, ReglaNegocioError } from '../../../shared/dominio/errores';
import { esDiaValido } from '../../../shared/dominio/fecha-lima';
import { DatosCupo } from './cupo';
import { Medico } from './medico';

/**
 * Spec 012 · Rol de turnos mensual, como lo arma el jefe de servicio en un hospital del MINSA:
 * M (mañana) y T (tarde) son de consulta externa y dan cupos; GD y GN son guardias de 12 horas
 * en emergencia (no dan citas); L es libre.
 */
export type TipoTurno = 'M' | 'T' | 'GD' | 'GN' | 'L';

export interface DefinicionTurno {
  nombre: string;
  inicio: string;
  fin: string;
  horas: number;
  /** true: consulta externa, genera cupos. */
  consulta: boolean;
}

export const TURNOS: Record<TipoTurno, DefinicionTurno> = {
  M: { nombre: 'Mañana', inicio: '07:00', fin: '13:00', horas: 6, consulta: true },
  T: { nombre: 'Tarde', inicio: '13:00', fin: '19:00', horas: 6, consulta: true },
  GD: { nombre: 'Guardia diurna', inicio: '07:00', fin: '19:00', horas: 12, consulta: false },
  GN: { nombre: 'Guardia nocturna', inicio: '19:00', fin: '07:00', horas: 12, consulta: false },
  L: { nombre: 'Libre', inicio: '', fin: '', horas: 0, consulta: false },
};
export const TIPOS_TURNO = Object.keys(TURNOS) as TipoTurno[];

/** RT-06: tope de horas programadas por médico en un mes. */
export const TOPE_HORAS_MES = 150;

export type TipoAusencia = 'VACACIONES' | 'LICENCIA' | 'CAPACITACION' | 'OTRO';
export const TIPOS_AUSENCIA: TipoAusencia[] = ['VACACIONES', 'LICENCIA', 'CAPACITACION', 'OTRO'];
/** RT-08: una ausencia dura como máximo 60 días seguidos. */
export const MAX_DIAS_AUSENCIA = 60;

/**
 * Spec 012 · RT-10: tipos de cupo. De cada 10 cupos de un turno, 6 se ofrecen en la web,
 * 3 se dan en la ventanilla de admisión (para quien no tiene internet) y 1 queda para referencias
 * de los puestos de salud.
 */
export type CanalCupo = 'WEB' | 'ADMISION' | 'REFERENCIA';
export const CANALES: CanalCupo[] = ['WEB', 'ADMISION', 'REFERENCIA'];
export const PATRON_CANALES: CanalCupo[] = ['WEB', 'WEB', 'ADMISION', 'WEB', 'WEB', 'ADMISION', 'WEB', 'WEB', 'ADMISION', 'REFERENCIA'];

export interface Turno {
  medicoId: string;
  dia: string;
  tipo: TipoTurno;
}

export interface Ausencia {
  id: string;
  medicoId: string;
  tipo: TipoAusencia;
  desde: string;
  hasta: string;
  motivo: string;
  anulada: boolean;
}

export interface Bloqueo {
  id: string;
  medicoId: string;
  dia: string;
  horaInicio: string;
  horaFin: string;
  motivo: string;
  anulado: boolean;
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
export const minutosDe = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
const aHora = (minutos: number) => `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;

/** Día anterior o siguiente de 'AAAA-MM-DD' (calculado al mediodía para no depender de la hora). */
export const moverDia = (dia: string, n: number) =>
  new Date(new Date(`${dia}T12:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
export const mesDe = (dia: string) => dia.slice(0, 7);
/** Días 'AAAA-MM-DD' de un mes 'AAAA-MM'. */
export function diasDelMes(mes: string): string[] {
  const dias: string[] = [];
  for (let d = `${mes}-01`; mesDe(d) === mes; d = moverDia(d, 1)) dias.push(d);
  return dias;
}
export const esMesValido = (mes: unknown): mes is string => typeof mes === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes);

export const ausenciaDelDia = (ausencias: Ausencia[], dia: string) =>
  ausencias.find((a) => !a.anulada && a.desde <= dia && dia <= a.hasta) ?? null;

export function esTipoTurno(valor: unknown): valor is TipoTurno {
  return typeof valor === 'string' && TIPOS_TURNO.includes(valor as TipoTurno);
}

export function horasDelMes(turnos: Turno[], mes: string): number {
  return turnos.filter((t) => mesDe(t.dia) === mes).reduce((suma, t) => suma + TURNOS[t.tipo].horas, 0);
}

export interface ContextoTurno {
  medico: Medico;
  dia: string;
  tipo: TipoTurno;
  hoy: string;
  /** Turnos del médico (al menos su mes y los días vecinos). */
  turnos: Turno[];
  ausencias: Ausencia[];
  /** RT-05: quién ya usa el mismo consultorio en esa franja (otro médico u horario fijo), o null. */
  consultorioOcupadoPor: string | null;
}

/**
 * Reglas del rol de turnos (spec 012, §3):
 * RT-02 no se cambian días pasados · RT-03 médico activo · RT-04 un día con ausencia solo puede ser libre ·
 * RT-05 un consultorio no lo usan dos médicos a la vez · RT-06 tope de 150 horas al mes ·
 * RT-07 después de una guardia nocturna el médico descansa (sin consulta ni guardia al día siguiente).
 */
export function validarTurno(c: ContextoTurno): void {
  if (!esDiaValido(c.dia)) throw new DatosInvalidosError('La fecha debe tener el formato AAAA-MM-DD');
  if (!esTipoTurno(c.tipo)) throw new DatosInvalidosError(`El turno debe ser uno de: ${TIPOS_TURNO.join(', ')}`, 'TURNO_INVALIDO');
  if (c.dia < c.hoy) throw new ReglaNegocioError('DIA_PASADO', 'RT-02: no se cambia el rol de un día que ya pasó');
  if (c.tipo === 'L') return;
  if (!c.medico.activo) throw new ReglaNegocioError('MEDICO_INACTIVO', 'RT-03: el médico está desactivado');
  const ausencia = ausenciaDelDia(c.ausencias, c.dia);
  if (ausencia) {
    throw new ReglaNegocioError('MEDICO_AUSENTE', `RT-04: el médico tiene ${ausencia.tipo.toLowerCase()} del ${ausencia.desde} al ${ausencia.hasta}`);
  }
  if (TURNOS[c.tipo].consulta && c.consultorioOcupadoPor) {
    throw new ReglaNegocioError('CONSULTORIO_OCUPADO', `RT-05: ${c.medico.consultorio} ya lo usa ${c.consultorioOcupadoPor} en ese turno`);
  }
  const otros = c.turnos.filter((t) => t.medicoId === c.medico.id && t.dia !== c.dia);
  const anterior = otros.find((t) => t.dia === moverDia(c.dia, -1));
  if (anterior?.tipo === 'GN') {
    throw new ReglaNegocioError('DESCANSO_POST_GUARDIA', 'RT-07: el día después de una guardia nocturna el médico descansa');
  }
  const siguiente = otros.find((t) => t.dia === moverDia(c.dia, 1));
  if (c.tipo === 'GN' && siguiente && siguiente.tipo !== 'L') {
    throw new ReglaNegocioError('DESCANSO_POST_GUARDIA', 'RT-07: después de una guardia nocturna el día siguiente debe quedar libre');
  }
  const horas = horasDelMes([...otros, { medicoId: c.medico.id, dia: c.dia, tipo: c.tipo }], mesDe(c.dia));
  if (horas > TOPE_HORAS_MES) {
    throw new ReglaNegocioError('TOPE_HORAS', `RT-06: con este turno el médico tendría ${horas} horas en el mes (máximo ${TOPE_HORAS_MES})`);
  }
}

/** RT-08: valida una ausencia nueva. */
export function validarAusencia(a: { tipo: unknown; desde: unknown; hasta: unknown; motivo: unknown }, hoy: string): void {
  if (typeof a.tipo !== 'string' || !TIPOS_AUSENCIA.includes(a.tipo as TipoAusencia)) {
    throw new DatosInvalidosError(`El tipo de ausencia debe ser uno de: ${TIPOS_AUSENCIA.join(', ')}`);
  }
  if (!esDiaValido(a.desde) || !esDiaValido(a.hasta)) throw new DatosInvalidosError('Las fechas deben tener el formato AAAA-MM-DD');
  if (a.hasta < a.desde) throw new DatosInvalidosError('RT-08: la fecha de fin no puede ser anterior a la de inicio');
  if (a.desde < hoy) throw new ReglaNegocioError('DIA_PASADO', 'RT-08: una ausencia no puede empezar en un día que ya pasó');
  if (moverDia(a.desde, MAX_DIAS_AUSENCIA - 1) < a.hasta) {
    throw new DatosInvalidosError(`RT-08: una ausencia dura como máximo ${MAX_DIAS_AUSENCIA} días`);
  }
  if (a.motivo !== undefined && a.motivo !== null && (typeof a.motivo !== 'string' || a.motivo.length > 120)) {
    throw new DatosInvalidosError('RT-08: el motivo tiene como máximo 120 caracteres');
  }
}

/** RT-09: valida un bloqueo de agenda (unas horas de un día con turno de consulta). */
export function validarBloqueo(b: { dia: unknown; horaInicio: unknown; horaFin: unknown; motivo: unknown }, hoy: string): void {
  if (!esDiaValido(b.dia)) throw new DatosInvalidosError('La fecha debe tener el formato AAAA-MM-DD');
  if (b.dia < hoy) throw new ReglaNegocioError('DIA_PASADO', 'RT-09: no se bloquea un día que ya pasó');
  if (typeof b.horaInicio !== 'string' || typeof b.horaFin !== 'string' || !HORA.test(b.horaInicio) || !HORA.test(b.horaFin)) {
    throw new DatosInvalidosError('Las horas deben tener el formato HH:MM');
  }
  if (minutosDe(b.horaFin) <= minutosDe(b.horaInicio)) throw new DatosInvalidosError('RT-09: la hora de fin debe ser posterior al inicio');
  if (typeof b.motivo !== 'string' || !b.motivo.trim() || b.motivo.length > 120) {
    throw new DatosInvalidosError('RT-09: escribe el motivo del bloqueo (máximo 120 caracteres)');
  }
}

/** Id determinista del cupo de un médico: volver a planificar nunca duplica cupos. */
export const idCupoMedico = (medicoId: string, dia: string, hora: string) => `md-${medicoId}-${dia.replaceAll('-', '')}-${hora.replace(':', '')}`;

/**
 * RT-11: cupos que debe tener un médico un día, según su turno, sus ausencias y sus bloqueos.
 * Un cupo cada `duracionMin` minutos dentro del turno de consulta; el canal sigue PATRON_CANALES.
 */
export function planificarCupos(medico: Medico, dia: string, turno: TipoTurno | undefined, ausencias: Ausencia[], bloqueos: Bloqueo[]): DatosCupo[] {
  if (!medico.activo || !turno || !TURNOS[turno].consulta || ausenciaDelDia(ausencias, dia)) return [];
  const def = TURNOS[turno];
  const delDia = bloqueos.filter((b) => !b.anulado && b.dia === dia);
  const cupos: DatosCupo[] = [];
  const fin = minutosDe(def.fin);
  let i = 0;
  for (let m = minutosDe(def.inicio); m + medico.duracionMin <= fin; m += medico.duracionMin, i++) {
    const bloqueado = delDia.some((b) => m < minutosDe(b.horaFin) && minutosDe(b.horaInicio) < m + medico.duracionMin);
    if (bloqueado) continue;
    const hora = aHora(m);
    cupos.push({
      id: idCupoMedico(medico.id, dia, hora),
      medicoId: medico.id,
      canal: PATRON_CANALES[i % PATRON_CANALES.length],
      establecimientoId: medico.establecimientoId,
      especialidadId: medico.especialidadId,
      consultorio: medico.consultorio,
      medico: medico.nombres,
      fechaHora: new Date(`${dia}T${hora}:00-05:00`),
      duracionMin: medico.duracionMin,
      estado: 'DISPONIBLE',
    });
  }
  return cupos;
}

/** RT-05: ¿se cruzan dos franjas 'HH:MM'? */
export const seCruzan = (a: { inicio: string; fin: string }, b: { inicio: string; fin: string }) =>
  minutosDe(a.inicio) < minutosDe(b.fin) && minutosDe(b.inicio) < minutosDe(a.fin);
