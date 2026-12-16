import { Pool } from 'pg';
import { Atencion, DatosAtencion } from '../dominio/atencion';
import { Cita } from '../dominio/cita';
import { DatosCupo } from '../dominio/cupo';
import { DatosMedico, Medico } from '../dominio/medico';
import { CitaAfectada, RepositorioAtenciones, RepositorioTurnos, ResultadoSincronizacion } from '../dominio/repositorios';
import { Ausencia, Bloqueo, Turno } from '../dominio/turnos';

const COLUMNAS_MEDICO = `id, cmp, nombres, dni, establecimiento_id AS "establecimientoId", especialidad_id AS "especialidadId",
  consultorio, duracion_min AS "duracionMin", activo`;
const COLUMNAS_AUSENCIA = `id, medico_id AS "medicoId", tipo, desde::text AS desde, hasta::text AS hasta, motivo, anulada`;
const COLUMNAS_BLOQUEO = `id, medico_id AS "medicoId", dia::text AS dia, hora_inicio AS "horaInicio", hora_fin AS "horaFin", motivo, anulado`;
/** Día en Lima de la columna fecha_hora de cupos. */
const DIA_LIMA = `(fecha_hora AT TIME ZONE 'America/Lima')::date`;

/** Spec 012 · médicos, rol de turnos, ausencias y bloqueos en PostgreSQL (migración 006). */
export class TurnosPostgresRepository implements RepositorioTurnos {
  constructor(private readonly bd: Pool) {}

  async medicos(filtro: { establecimientoId?: string; especialidadId?: string } = {}) {
    const { rows } = await this.bd.query<DatosMedico>(
      `SELECT ${COLUMNAS_MEDICO} FROM medicos
       WHERE ($1::text IS NULL OR establecimiento_id = $1) AND ($2::text IS NULL OR especialidad_id = $2)
       ORDER BY nombres`,
      [filtro.establecimientoId ?? null, filtro.especialidadId ?? null]);
    return rows.map((f) => Medico.restaurar(f));
  }

  private async uno(condicion: string, valor: string) {
    const { rows } = await this.bd.query<DatosMedico>(`SELECT ${COLUMNAS_MEDICO} FROM medicos WHERE ${condicion} = $1`, [valor]);
    return rows[0] ? Medico.restaurar(rows[0]) : null;
  }
  medico(id: string) { return this.uno('id', id); }
  medicoPorDni(dni: string) { return this.uno('dni', dni); }
  medicoPorCmp(cmp: string) { return this.uno('cmp', cmp); }

  async guardarMedico(medico: Medico) {
    const m = medico.instantanea();
    await this.bd.query(
      `INSERT INTO medicos (id, cmp, nombres, dni, establecimiento_id, especialidad_id, consultorio, duracion_min, activo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO UPDATE SET cmp = $2, nombres = $3, dni = $4, consultorio = $7, duracion_min = $8, activo = $9, actualizado_en = now()`,
      [m.id, m.cmp, m.nombres, m.dni, m.establecimientoId, m.especialidadId, m.consultorio, m.duracionMin, m.activo]);
  }

  async turnos(medicoIds: string[], desde: string, hasta: string) {
    if (!medicoIds.length) return [];
    const { rows } = await this.bd.query<Turno>(
      `SELECT medico_id AS "medicoId", dia::text AS dia, tipo FROM turnos
       WHERE medico_id = ANY($1::text[]) AND dia BETWEEN $2::date AND $3::date ORDER BY dia`,
      [medicoIds, desde, hasta]);
    return rows;
  }

  async guardarTurnos(turnos: Turno[]) {
    if (!turnos.length) return;
    await this.bd.query(
      `INSERT INTO turnos (medico_id, dia, tipo) SELECT * FROM unnest($1::text[], $2::date[], $3::text[])
       ON CONFLICT (medico_id, dia) DO UPDATE SET tipo = EXCLUDED.tipo`,
      [turnos.map((t) => t.medicoId), turnos.map((t) => t.dia), turnos.map((t) => t.tipo)]);
  }

  async ausencias(medicoIds: string[]) {
    if (!medicoIds.length) return [];
    const { rows } = await this.bd.query<Ausencia>(`SELECT ${COLUMNAS_AUSENCIA} FROM ausencias WHERE medico_id = ANY($1::text[]) ORDER BY desde`, [medicoIds]);
    return rows;
  }
  async ausencia(id: string) {
    const { rows } = await this.bd.query<Ausencia>(`SELECT ${COLUMNAS_AUSENCIA} FROM ausencias WHERE id = $1`, [id]);
    return rows[0] ?? null;
  }
  async guardarAusencia(a: Ausencia) {
    await this.bd.query(
      `INSERT INTO ausencias (id, medico_id, tipo, desde, hasta, motivo, anulada) VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO UPDATE SET anulada = $7`,
      [a.id, a.medicoId, a.tipo, a.desde, a.hasta, a.motivo, a.anulada]);
  }

  async bloqueos(medicoIds: string[], desde: string, hasta: string) {
    if (!medicoIds.length) return [];
    const { rows } = await this.bd.query<Bloqueo>(
      `SELECT ${COLUMNAS_BLOQUEO} FROM bloqueos WHERE medico_id = ANY($1::text[]) AND dia BETWEEN $2::date AND $3::date ORDER BY dia, hora_inicio`,
      [medicoIds, desde, hasta]);
    return rows;
  }
  async bloqueo(id: string) {
    const { rows } = await this.bd.query<Bloqueo>(`SELECT ${COLUMNAS_BLOQUEO} FROM bloqueos WHERE id = $1`, [id]);
    return rows[0] ?? null;
  }
  async guardarBloqueo(b: Bloqueo) {
    await this.bd.query(
      `INSERT INTO bloqueos (id, medico_id, dia, hora_inicio, hora_fin, motivo, anulado) VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO UPDATE SET anulado = $7`,
      [b.id, b.medicoId, b.dia, b.horaInicio, b.horaFin, b.motivo, b.anulado]);
  }

  /** RT-11 y RT-12 en una transacción: si algo falla, ni los cupos ni las citas cambian. */
  async sincronizarCupos(medico: Medico, dias: string[], deseados: DatosCupo[], ahora: Date): Promise<ResultadoSincronizacion> {
    const ids = deseados.map((c) => c.id);
    const cliente = await this.bd.connect();
    try {
      await cliente.query('BEGIN');
      const filtro = `medico_id = $1 AND fecha_hora > $2 AND ${DIA_LIMA} = ANY($3::date[])`;
      // 1) Nombre y consultorio actuales en todos los cupos futuros de esos días.
      await cliente.query(`UPDATE cupos SET medico = $4, consultorio = $5 WHERE ${filtro}`, [medico.id, ahora, dias, medico.nombres, medico.consultorio]);
      // 2) Libres que sobran: se anulan.
      const anulados = await cliente.query(`UPDATE cupos SET estado = 'ANULADO' WHERE ${filtro} AND estado = 'DISPONIBLE' AND NOT (id = ANY($4::text[]))`,
        [medico.id, ahora, dias, ids]);
      // 3) Ocupados que sobran: se suspenden y su cita queda por reprogramar.
      const suspendidos = await cliente.query<{ id: string }>(
        `UPDATE cupos SET suspendido = true WHERE ${filtro} AND estado = 'OCUPADO' AND NOT suspendido AND NOT (id = ANY($4::text[])) RETURNING id`,
        [medico.id, ahora, dias, ids]);
      const { rows: afectadas } = await cliente.query<CitaAfectada>(
        `UPDATE citas ci SET por_reprogramar = true FROM cupos c
         WHERE ci.cupo_id = c.id AND c.id = ANY($1::text[]) AND ci.estado = 'RESERVADA' AND NOT ci.por_reprogramar
         RETURNING ci.id AS "citaId", ci.paciente_id AS "pacienteId", ci.codigo, c.fecha_hora AS "fechaHora",
           c.especialidad_id AS "especialidadId", c.establecimiento_id AS "establecimientoId", c.consultorio`,
        [suspendidos.rows.map((f) => f.id)]);
      // 4) Ocupados que vuelven a tener médico: se restablecen.
      const vuelven = await cliente.query<{ id: string }>(
        `UPDATE cupos SET suspendido = false WHERE ${filtro} AND estado = 'OCUPADO' AND suspendido AND id = ANY($4::text[]) RETURNING id`,
        [medico.id, ahora, dias, ids]);
      const restablecidas = await cliente.query(
        `UPDATE citas SET por_reprogramar = false WHERE cupo_id = ANY($1::text[]) AND estado = 'RESERVADA' AND por_reprogramar`,
        [vuelven.rows.map((f) => f.id)]);
      // 5) Los que faltan se crean, o se reactivan si estaban anulados.
      let ofrecidos = 0;
      for (let i = 0; i < deseados.length; i += 500) {
        const lote = deseados.slice(i, i + 500);
        const r = await cliente.query(
          `INSERT INTO cupos (id, establecimiento_id, especialidad_id, consultorio, medico, fecha_hora, duracion_min, estado, medico_id, canal)
           SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::timestamptz[], $7::int[], $8::text[], $9::text[], $10::text[])
           ON CONFLICT (id) DO UPDATE SET estado = 'DISPONIBLE', canal = EXCLUDED.canal, suspendido = false WHERE cupos.estado = 'ANULADO'`,
          [lote.map((c) => c.id), lote.map((c) => c.establecimientoId), lote.map((c) => c.especialidadId), lote.map((c) => c.consultorio),
            lote.map((c) => c.medico), lote.map((c) => c.fechaHora), lote.map((c) => c.duracionMin), lote.map((c) => c.estado),
            lote.map((c) => c.medicoId ?? medico.id), lote.map((c) => c.canal ?? 'WEB')]);
        ofrecidos += r.rowCount ?? 0;
      }
      await cliente.query('COMMIT');
      return { ofrecidos, anulados: anulados.rowCount ?? 0, afectadas, restablecidas: restablecidas.rowCount ?? 0 };
    } catch (e) {
      await cliente.query('ROLLBACK');
      throw e;
    } finally {
      cliente.release();
    }
  }
}

interface FilaAtencion extends Omit<DatosAtencion, 'proximoControlDias'> { proximoControlDias: number | null }

const COLUMNAS_ATENCION = `cita_id AS "citaId", medico_id AS "medicoId", medico, paciente_id AS "pacienteId", especialidad_id AS "especialidadId",
  establecimiento_id AS "establecimientoId", fecha_hora AS "fechaHora", registrada_en AS "registradaEn", motivo, signos, diagnosticos,
  indicaciones, proximo_control_dias AS "proximoControlDias"`;

/** Spec 013 · atenciones en PostgreSQL. */
export class AtencionesPostgresRepository implements RepositorioAtenciones {
  constructor(private readonly bd: Pool) {}

  /** RM-06: la atención y el estado ATENDIDA de la cita se guardan juntos. */
  async registrar(atencion: Atencion, cita: Cita) {
    const a = atencion.instantanea();
    const cliente = await this.bd.connect();
    try {
      await cliente.query('BEGIN');
      await cliente.query(
        `INSERT INTO atenciones (cita_id, medico_id, medico, paciente_id, especialidad_id, establecimiento_id, fecha_hora, registrada_en,
           motivo, signos, diagnosticos, indicaciones, proximo_control_dias)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         ON CONFLICT (cita_id) DO UPDATE SET registrada_en = $8, motivo = $9, signos = $10, diagnosticos = $11, indicaciones = $12, proximo_control_dias = $13`,
        [a.citaId, a.medicoId, a.medico, a.pacienteId, a.especialidadId, a.establecimientoId, a.fechaHora, a.registradaEn,
          a.motivo, JSON.stringify(a.signos), JSON.stringify(a.diagnosticos), a.indicaciones, a.proximoControlDias]);
      await cliente.query('UPDATE citas SET estado = $2, llegada_en = $3 WHERE id = $1', [cita.id, cita.estado, cita.llegadaEn]);
      await cliente.query('COMMIT');
    } catch (e) {
      await cliente.query('ROLLBACK');
      throw e;
    } finally {
      cliente.release();
    }
  }

  async deCita(citaId: string) {
    const { rows } = await this.bd.query<FilaAtencion>(`SELECT ${COLUMNAS_ATENCION} FROM atenciones WHERE cita_id = $1`, [citaId]);
    return rows[0] ? Atencion.restaurar(rows[0]) : null;
  }

  async delPaciente(pacienteId: string, limite: number) {
    const { rows } = await this.bd.query<FilaAtencion>(
      `SELECT ${COLUMNAS_ATENCION} FROM atenciones WHERE paciente_id = $1 ORDER BY fecha_hora DESC LIMIT $2`, [pacienteId, limite]);
    return rows.map((f) => Atencion.restaurar(f));
  }
}
