import { DatosInvalidosError, ErrorAplicacion, NoEncontradoError } from '../../../shared/dominio/errores';
import { diaEnLima, esDiaValido, formatoLima, inicioDelDiaEnLima, sumarDias } from '../../../shared/dominio/fecha-lima';
import { Reloj } from '../../../shared/dominio/reloj';
import { Cita } from '../dominio/cita';
import { EstadoCita } from '../dominio/estado-cita';
import { RepositorioCatalogo, RepositorioCitas, RepositorioPersonal } from '../dominio/repositorios';

/** RI-02: un informe abarca como máximo 31 días. */
export const DIAS_MAXIMOS_INFORME = 31;
/** RI-02: se puede mirar hasta un año atrás y hasta 7 días adelante (lo mismo que ve la agenda, RA-06). */
export const DIAS_ATRAS_INFORME = 365;
export const DIAS_ADELANTE_INFORME = 7;

export interface ConteoCitas {
  /** Citas no canceladas del periodo. */
  citas: number;
  atendidas: number;
  noLlegaron: number;
  /** Llegaron a admisión pero aún no se marcan como atendidas. */
  enEspera: number;
  /** Todavía no es su hora o están dentro de la tolerancia (RA-04). */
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
  /** RI-05: atendidas ÷ (atendidas + no llegaron), en %, con un decimal. Null si ninguna cita terminó. */
  asistencia: number | null;
  /** Hora con más citas (no canceladas); null si no hay citas. */
  horaPico: { hora: string; citas: number } | null;
  porDia: ({ fecha: string } & ConteoCitas)[];
  porHora: { hora: string; citas: number }[];
}

const vacio = (): ConteoCitas => ({ citas: 0, atendidas: 0, noLlegaron: 0, enEspera: 0, porLlegar: 0, canceladas: 0 });
const diaSiguiente = (dia: string) => diaEnLima(sumarDias(new Date(inicioDelDiaEnLima(dia).getTime() + 12 * 3600_000), 1));
const diasEntre = (desde: string, hasta: string) =>
  Math.round((inicioDelDiaEnLima(hasta).getTime() - inicioDelDiaEnLima(desde).getTime()) / 86_400_000);
const esDomingo = (dia: string) => new Date(`${dia}T12:00:00-05:00`).getUTCDay() === 0;

/** RI-04: el mismo criterio de la agenda de admisión (spec 007) para saber en qué quedó cada cita. */
function sumar(conteo: ConteoCitas, c: Cita, ahora: Date): void {
  if (c.estado === EstadoCita.CANCELADA) { conteo.canceladas++; return; }
  conteo.citas++;
  if (c.estado === EstadoCita.ATENDIDA) conteo.atendidas++;
  else if (c.estado === EstadoCita.NO_ASISTIO) conteo.noLlegaron++;
  else if (c.llegadaEn) conteo.enEspera++;
  else if (c.vencioLaTolerancia(ahora)) conteo.noLlegaron++;
  else conteo.porLlegar++;
}

/**
 * Spec 009 · Informes del personal de salud: resumen de las citas de UN servicio de SU establecimiento
 * en un rango de fechas. Solo cifras agregadas, sin nombres ni DNI de pacientes (RI-03).
 */
export class InformeCitasUseCase {
  constructor(
    private readonly citas: RepositorioCitas,
    private readonly catalogo: RepositorioCatalogo,
    private readonly personal: RepositorioPersonal,
    private readonly reloj: Reloj,
  ) {}

  async generar(dniPersonal: string, consulta: { especialidadId?: unknown; desde?: unknown; hasta?: unknown }): Promise<InformeCitas> {
    // RI-01: el establecimiento sale de la cuenta del personal, nunca de la petición.
    const establecimientoId = await this.personal.establecimientoDe(dniPersonal);
    if (!establecimientoId) throw new ErrorAplicacion('PROHIBIDO', 'SIN_ESTABLECIMIENTO', 'Tu cuenta no está asignada a un establecimiento');
    const { especialidadId } = consulta;
    if (typeof especialidadId !== 'string' || !especialidadId) throw new DatosInvalidosError('Elige un servicio', 'ESPECIALIDAD_REQUERIDA');
    const servicio = (await this.catalogo.especialidadesDelEstablecimiento(establecimientoId)).find((e) => e.id === especialidadId);
    if (!servicio) throw new NoEncontradoError('SERVICIO_NO_EXISTE', 'Tu establecimiento no atiende ese servicio');

    const ahora = this.reloj.ahora();
    const { desde, hasta } = this.periodo(consulta.desde, consulta.hasta, diaEnLima(ahora));

    const dias: string[] = [];
    for (let d = desde; d <= hasta; d = diaSiguiente(d)) dias.push(d);
    const citasPorDia = await Promise.all(dias.map((d) => this.citas.delDia(establecimientoId, especialidadId, d)));

    const totales = { ...vacio(), reprogramadas: 0 };
    const horas = new Map<string, number>();
    const porDia = dias.map((fecha, i) => {
      const conteo = vacio();
      for (const c of citasPorDia[i]) {
        sumar(conteo, c, ahora);
        sumar(totales, c, ahora);
        if (c.reprogramaciones > 0 && c.estado !== EstadoCita.CANCELADA) totales.reprogramadas++;
        if (c.estado !== EstadoCita.CANCELADA) {
          const hora = `${formatoLima(c.cupo.fechaHora).slice(11, 13)}:00`;
          horas.set(hora, (horas.get(hora) ?? 0) + 1);
        }
      }
      return { fecha, ...conteo };
    // Los domingos no hay atención: solo se listan si tuvieron alguna cita.
    }).filter((d) => !esDomingo(d.fecha) || d.citas + d.canceladas > 0);

    const porHora = [...horas.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([hora, citas]) => ({ hora, citas }));
    const terminadas = totales.atendidas + totales.noLlegaron;
    const establecimiento = await this.catalogo.establecimiento(establecimientoId);
    return {
      establecimiento: { id: establecimientoId, nombre: establecimiento?.nombre ?? establecimientoId },
      servicio: { id: servicio.id, nombre: servicio.nombre },
      desde,
      hasta,
      generadoEn: formatoLima(ahora),
      totales,
      asistencia: terminadas ? Math.round((totales.atendidas / terminadas) * 1000) / 10 : null,
      horaPico: porHora.reduce<InformeCitas['horaPico']>((pico, h) => (!pico || h.citas > pico.citas ? h : pico), null),
      porDia,
      porHora,
    };
  }

  /** RI-06: el mismo informe como CSV para abrirlo en Excel (separador «;» y BOM UTF-8 para las tildes). */
  async csv(dniPersonal: string, consulta: { especialidadId?: unknown; desde?: unknown; hasta?: unknown }) {
    const i = await this.generar(dniPersonal, consulta);
    const fila = (...celdas: (string | number | null)[]) => celdas.map((c) => {
      const texto = c === null ? '' : String(c);
      return /[;"\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
    }).join(';');
    const lineas = [
      fila('Informe de citas', `${i.establecimiento.nombre} · ${i.servicio.nombre}`),
      fila('Periodo', `${i.desde} al ${i.hasta}`),
      fila('Generado', i.generadoEn),
      '',
      fila('Citas', 'Atendidas', 'No llegaron', 'En espera', 'Por llegar', 'Canceladas', 'Reprogramadas', 'Asistencia %', 'Hora pico'),
      fila(i.totales.citas, i.totales.atendidas, i.totales.noLlegaron, i.totales.enEspera, i.totales.porLlegar, i.totales.canceladas,
        i.totales.reprogramadas, i.asistencia, i.horaPico?.hora ?? null),
      '',
      fila('Fecha', 'Citas', 'Atendidas', 'No llegaron', 'En espera', 'Por llegar', 'Canceladas'),
      ...i.porDia.map((d) => fila(d.fecha, d.citas, d.atendidas, d.noLlegaron, d.enEspera, d.porLlegar, d.canceladas)),
      '',
      fila('Hora', 'Citas'),
      ...i.porHora.map((h) => fila(h.hora, h.citas)),
    ];
    return {
      nombre: `informe-${i.servicio.id}-${i.desde}-al-${i.hasta}.csv`,
      contenido: '﻿' + lineas.join('\r\n') + '\r\n',
    };
  }

  /** RI-02: por defecto, los últimos 7 días hasta hoy. */
  private periodo(desdePedido: unknown, hastaPedido: unknown, hoy: string) {
    const vacio = (v: unknown) => v === undefined || v === '';
    for (const v of [desdePedido, hastaPedido]) {
      if (!vacio(v) && !esDiaValido(v)) throw new DatosInvalidosError('Las fechas deben tener el formato AAAA-MM-DD');
    }
    const hasta = vacio(hastaPedido) ? hoy : (hastaPedido as string);
    const desde = vacio(desdePedido) ? diaEnLima(sumarDias(inicioDelDiaEnLima(hasta), -6 + 0.5)) : (desdePedido as string);
    if (desde > hasta) throw new DatosInvalidosError('La fecha inicial no puede ser posterior a la final', 'RANGO_INVALIDO');
    if (diasEntre(desde, hasta) + 1 > DIAS_MAXIMOS_INFORME) {
      throw new DatosInvalidosError(`El informe abarca como máximo ${DIAS_MAXIMOS_INFORME} días`, 'RANGO_DEMASIADO_LARGO');
    }
    if (diasEntre(desde, hoy) > DIAS_ATRAS_INFORME || diasEntre(hoy, hasta) > DIAS_ADELANTE_INFORME) {
      throw new DatosInvalidosError(`Elige fechas entre un año atrás y ${DIAS_ADELANTE_INFORME} días adelante`, 'FECHA_FUERA_DE_RANGO');
    }
    return { desde, hasta };
  }
}
