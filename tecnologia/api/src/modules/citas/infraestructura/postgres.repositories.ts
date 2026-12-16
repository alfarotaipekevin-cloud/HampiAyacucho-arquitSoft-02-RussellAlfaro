import { Pool } from 'pg';
import { ReglaNegocioError } from '../../../shared/dominio/errores';
import { inicioDelDiaEnLima, sumarDias } from '../../../shared/dominio/fecha-lima';
import { Especialidad, Establecimiento } from '../dominio/catalogo';
import { Cita } from '../dominio/cita';
import { Cupo, EstadoCupo } from '../dominio/cupo';
import { EstadoCita, EstadoNotificacion } from '../dominio/estado-cita';
import { DIAS_DE_CUPOS, DatosProgramacion, Programacion } from '../dominio/programacion';
import type { CanalCupo } from '../dominio/turnos';
import {
  RepositorioCatalogo, RepositorioCitas, RepositorioCupos, RepositorioPersonal, RepositorioProgramaciones, RepositorioResumenAdmin, UsoProgramacion,
} from '../dominio/repositorios';

const COLUMNAS_ESTABLECIMIENTO = 'id, nombre, nombre_corto AS "nombreCorto", nivel, provincia, direccion';

export class CatalogoPostgresRepository implements RepositorioCatalogo {
  constructor(private readonly bd: Pool) {}

  async especialidades() {
    const { rows } = await this.bd.query<Especialidad>('SELECT id, nombre FROM especialidades ORDER BY nombre');
    return rows;
  }

  async especialidad(id: string) {
    const { rows } = await this.bd.query<Especialidad>('SELECT id, nombre FROM especialidades WHERE id = $1', [id]);
    return rows[0] ?? null;
  }

  async establecimientos() {
    const { rows } = await this.bd.query<Establecimiento>(`SELECT ${COLUMNAS_ESTABLECIMIENTO} FROM establecimientos ORDER BY nombre`);
    return rows;
  }

  async establecimiento(id: string) {
    const { rows } = await this.bd.query<Establecimiento>(
      `SELECT ${COLUMNAS_ESTABLECIMIENTO} FROM establecimientos WHERE id = $1`, [id]);
    return rows[0] ?? null;
  }

  async establecimientosConEspecialidad(especialidadId: string) {
    const { rows } = await this.bd.query<Establecimiento>(
      `SELECT ${COLUMNAS_ESTABLECIMIENTO} FROM establecimientos e
       WHERE EXISTS (SELECT 1 FROM ofertas o WHERE o.establecimiento_id = e.id AND o.especialidad_id = $1)
       ORDER BY e.nombre`,
      [especialidadId],
    );
    return rows;
  }

  async especialidadesDelEstablecimiento(establecimientoId: string) {
    const { rows } = await this.bd.query<Especialidad>(
      `SELECT e.id, e.nombre FROM especialidades e
       JOIN ofertas o ON o.especialidad_id = e.id AND o.establecimiento_id = $1
       ORDER BY e.nombre`,
      [establecimientoId],
    );
    return rows;
  }
}

/** Spec 010 · RAD-09: un cupo que se libera queda ANULADO si su programación está desactivada. */
const LIBERAR_CUPO = `CASE WHEN $2 = 'DISPONIBLE' AND (cupos.suspendido OR EXISTS (
    SELECT 1 FROM programaciones p WHERE p.id = cupos.programacion_id AND NOT p.activa)) THEN 'ANULADO' ELSE $2 END`;
// Spec 012 · RT-12: también queda ANULADO el cupo suspendido (su médico ya no atiende a esa hora).

const COLUMNAS_CUPO = `c.id, c.establecimiento_id AS "establecimientoId", c.especialidad_id AS "especialidadId",
  c.consultorio, c.medico, c.fecha_hora AS "fechaHora", c.duracion_min AS "duracionMin", c.estado,
  c.medico_id AS "medicoId", c.canal, c.suspendido`;

interface FilaCupo {
  id: string; establecimientoId: string; especialidadId: string; consultorio: string; medico: string;
  fechaHora: Date; duracionMin: number; estado: EstadoCupo;
  medicoId: string | null; canal: CanalCupo; suspendido: boolean;
}

/**
 * ADR-007: las búsquedas de cupos (lectura masiva) pueden ir a una réplica de lectura.
 * buscarPorId se usa al reservar, así que siempre lee del primario (sin retraso de réplica).
 */
export class CuposPostgresRepository implements RepositorioCupos {
  constructor(private readonly bd: Pool, private readonly bdLectura: Pool = bd) {}

  async buscarPorId(id: string) {
    const { rows } = await this.bd.query<FilaCupo>(`SELECT ${COLUMNAS_CUPO} FROM cupos c WHERE c.id = $1`, [id]);
    return rows[0] ? new Cupo(rows[0]) : null;
  }

  async disponibles(especialidadId: string, establecimientoId: string, desde: Date, hasta: Date) {
    const { rows } = await this.bdLectura.query<FilaCupo>(
      `SELECT ${COLUMNAS_CUPO} FROM cupos c
       WHERE c.especialidad_id = $1 AND c.establecimiento_id = $2 AND c.estado = 'DISPONIBLE'
         AND c.fecha_hora > $3 AND c.fecha_hora < $4
       ORDER BY c.fecha_hora`,
      [especialidadId, establecimientoId, desde, hasta],
    );
    return rows.map((f) => new Cupo(f));
  }
}

interface FilaCita extends FilaCupo {
  cita_id: string; codigo: string; paciente_id: string; dni_paciente: string;
  cita_estado: EstadoCita; notificacion: EstadoNotificacion; creada_en: Date; llegada_en: Date | null; reprogramaciones: number;
  por_reprogramar: boolean;
}

const SELECT_CITA = `SELECT ci.id AS cita_id, ci.codigo, ci.paciente_id, ci.dni_paciente, ci.estado AS cita_estado,
  ci.notificacion, ci.creada_en, ci.llegada_en, ci.reprogramaciones, ci.por_reprogramar, ${COLUMNAS_CUPO}
  FROM citas ci JOIN cupos c ON c.id = ci.cupo_id`;

const aCita = (f: FilaCita) =>
  Cita.restaurar({
    id: f.cita_id, codigo: f.codigo, pacienteId: f.paciente_id, dniPaciente: f.dni_paciente,
    estado: f.cita_estado, notificacion: f.notificacion, creadaEn: f.creada_en, llegadaEn: f.llegada_en,
    reprogramaciones: f.reprogramaciones, porReprogramar: f.por_reprogramar,
    cupo: new Cupo({
      id: f.id, establecimientoId: f.establecimientoId, especialidadId: f.especialidadId, consultorio: f.consultorio,
      medico: f.medico, fechaHora: f.fechaHora, duracionMin: f.duracionMin, estado: f.estado,
      medicoId: f.medicoId, canal: f.canal, suspendido: f.suspendido,
    }),
  });

export class CitasPostgresRepository implements RepositorioCitas {
  constructor(private readonly bd: Pool) {}

  async contarReservadas(pacienteId: string) {
    const { rows } = await this.bd.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM citas WHERE paciente_id = $1 AND estado = 'RESERVADA'`, [pacienteId]);
    return rows[0].total;
  }

  async existeReservadaEnEspecialidadYDia(pacienteId: string, especialidadId: string, dia: string) {
    const inicio = inicioDelDiaEnLima(dia);
    const { rows } = await this.bd.query(
      `SELECT 1 FROM citas ci JOIN cupos c ON c.id = ci.cupo_id
       WHERE ci.paciente_id = $1 AND ci.estado = 'RESERVADA' AND c.especialidad_id = $2
         AND c.fecha_hora >= $3 AND c.fecha_hora < $4 LIMIT 1`,
      [pacienteId, especialidadId, inicio, sumarDias(inicio, 1)],
    );
    return rows.length > 0;
  }

  /**
   * RN-11: el UPDATE solo ocupa el cupo si sigue DISPONIBLE; PostgreSQL bloquea la fila,
   * así que de dos reservas simultáneas solo una afecta 1 fila. El índice único
   * citas_un_dia_por_especialidad protege RN-02 ante dos pestañas del mismo paciente.
   */
  async guardarReserva(cita: Cita) {
    const cliente = await this.bd.connect();
    try {
      await cliente.query('BEGIN');
      const ocupado = await cliente.query(
        `UPDATE cupos SET estado = 'OCUPADO' WHERE id = $1 AND estado = 'DISPONIBLE'`, [cita.cupo.id]);
      if (ocupado.rowCount !== 1) {
        throw new ReglaNegocioError('CUPO_NO_DISPONIBLE', 'RN-01: el cupo ya no está disponible');
      }
      await cliente.query(
        `INSERT INTO citas (id, codigo, paciente_id, dni_paciente, cupo_id, especialidad_id, dia_lima, estado, notificacion, creada_en)
         VALUES ($1, $2, $3, $4, $5, $6, (($7::timestamptz) AT TIME ZONE 'America/Lima')::date, $8, $9, $10)`,
        [cita.id, cita.codigo, cita.pacienteId, cita.dniPaciente, cita.cupo.id, cita.cupo.especialidadId,
          cita.cupo.fechaHora, cita.estado, cita.notificacion, cita.creadaEn],
      );
      await cliente.query('COMMIT');
    } catch (e: any) {
      await cliente.query('ROLLBACK');
      if (e?.code === '23505' && e?.constraint === 'citas_un_dia_por_especialidad') {
        throw new ReglaNegocioError('CITA_DUPLICADA', 'RN-02: ya tienes una cita en esta especialidad ese día');
      }
      throw e;
    } finally {
      cliente.release();
    }
  }

  async actualizar(cita: Cita) {
    const cliente = await this.bd.connect();
    try {
      await cliente.query('BEGIN');
      await cliente.query('UPDATE citas SET estado = $2, notificacion = $3, llegada_en = $4 WHERE id = $1',
        [cita.id, cita.estado, cita.notificacion, cita.llegadaEn]);
      // Spec 010 · RAD-09: si el horario del médico se desactivó, el cupo que se libera queda ANULADO.
      await cliente.query(`UPDATE cupos SET estado = ${LIBERAR_CUPO} WHERE id = $1`, [cita.cupo.id, cita.cupo.instantanea().estado]);
      await cliente.query('COMMIT');
    } catch (e) {
      await cliente.query('ROLLBACK');
      throw e;
    } finally {
      cliente.release();
    }
  }

  /**
   * RR-08: como en la reserva, el UPDATE solo ocupa el nuevo cupo si sigue DISPONIBLE.
   * La cita solo se mueve si sigue RESERVADA, sin llegada y con el mismo conteo (otra pestaña no la cambió antes).
   * El índice citas_un_dia_por_especialidad protege RN-02.
   */
  async reprogramar(cita: Cita, cupoAnterior: Cupo) {
    const cupoAnteriorId = cupoAnterior.id;
    const cliente = await this.bd.connect();
    try {
      await cliente.query('BEGIN');
      const ocupado = await cliente.query(
        `UPDATE cupos SET estado = 'OCUPADO' WHERE id = $1 AND estado = 'DISPONIBLE'`, [cita.cupo.id]);
      if (ocupado.rowCount !== 1) {
        throw new ReglaNegocioError('CUPO_NO_DISPONIBLE', 'RN-01: el cupo ya no está disponible');
      }
      const movida = await cliente.query(
        `UPDATE citas SET cupo_id = $2, dia_lima = (($3::timestamptz) AT TIME ZONE 'America/Lima')::date,
           reprogramaciones = $4, notificacion = $5, por_reprogramar = false
         WHERE id = $1 AND cupo_id = $6 AND estado = 'RESERVADA' AND llegada_en IS NULL AND reprogramaciones = $4 - 1`,
        [cita.id, cita.cupo.id, cita.cupo.fechaHora, cita.reprogramaciones, cita.notificacion, cupoAnteriorId],
      );
      if (movida.rowCount !== 1) {
        throw new ReglaNegocioError('CITA_CAMBIADA', 'La cita cambió mientras la reprogramabas; vuelve a intentarlo');
      }
      await cliente.query(`UPDATE cupos SET estado = ${LIBERAR_CUPO} WHERE id = $1`, [cupoAnteriorId, 'DISPONIBLE']);
      await cliente.query('COMMIT');
    } catch (e: any) {
      await cliente.query('ROLLBACK');
      if (e?.code === '23505' && e?.constraint === 'citas_un_dia_por_especialidad') {
        throw new ReglaNegocioError('CITA_DUPLICADA', 'RN-02: ya tienes una cita en esta especialidad ese día');
      }
      throw e;
    } finally {
      cliente.release();
    }
  }

  async buscarPorId(id: string) {
    const { rows } = await this.bd.query<FilaCita>(`${SELECT_CITA} WHERE ci.id = $1`, [id]);
    return rows[0] ? aCita(rows[0]) : null;
  }

  async delPaciente(pacienteId: string) {
    const { rows } = await this.bd.query<FilaCita>(`${SELECT_CITA} WHERE ci.paciente_id = $1`, [pacienteId]);
    return rows.map(aCita);
  }

  async buscarPorCodigo(codigo: string) {
    const { rows } = await this.bd.query<FilaCita>(`${SELECT_CITA} WHERE ci.codigo = $1`, [codigo]);
    return rows[0] ? aCita(rows[0]) : null;
  }

  /** Usa el índice citas_agenda (dia_lima, especialidad_id). */
  async delDia(establecimientoId: string, especialidadId: string, dia: string) {
    const { rows } = await this.bd.query<FilaCita>(
      `${SELECT_CITA} WHERE ci.dia_lima = $1 AND ci.especialidad_id = $2 AND c.establecimiento_id = $3 ORDER BY c.fecha_hora`,
      [dia, especialidadId, establecimientoId],
    );
    return rows.map(aCita);
  }

  /** Spec 013 · usa el índice cupos_medico. */
  async delMedico(medicoId: string, dia: string) {
    const inicio = inicioDelDiaEnLima(dia);
    const { rows } = await this.bd.query<FilaCita>(
      `${SELECT_CITA} WHERE c.medico_id = $1 AND c.fecha_hora >= $2 AND c.fecha_hora < $3 ORDER BY c.fecha_hora`,
      [medicoId, inicio, sumarDias(inicio, 1)],
    );
    return rows.map(aCita);
  }
}

export class PersonalPostgresRepository implements RepositorioPersonal {
  constructor(private readonly bd: Pool) {}

  async establecimientoDe(dni: string) {
    const { rows } = await this.bd.query<{ establecimiento_id: string }>(
      'SELECT establecimiento_id FROM personal_establecimiento WHERE dni = $1', [dni]);
    return rows[0]?.establecimiento_id ?? null;
  }

  async asignaciones() {
    const { rows } = await this.bd.query<{ dni: string; establecimientoId: string }>(
      'SELECT dni, establecimiento_id AS "establecimientoId" FROM personal_establecimiento ORDER BY dni');
    return rows;
  }

  async asignar(dni: string, establecimientoId: string | null) {
    if (establecimientoId) {
      await this.bd.query(
        `INSERT INTO personal_establecimiento (dni, establecimiento_id) VALUES ($1, $2)
         ON CONFLICT (dni) DO UPDATE SET establecimiento_id = EXCLUDED.establecimiento_id`, [dni, establecimientoId]);
    } else {
      await this.bd.query('DELETE FROM personal_establecimiento WHERE dni = $1', [dni]);
    }
  }
}

/** Columnas de programaciones con los nombres de DatosProgramacion (también la usa la semilla). */
export const COLUMNAS_PROGRAMACION = `id, establecimiento_id AS "establecimientoId", especialidad_id AS "especialidadId", medico, consultorio,
  dias::int[] AS dias, hora_inicio AS "horaInicio", hora_fin AS "horaFin", duracion_min AS "duracionMin", activa`;

export class ProgramacionesPostgresRepository implements RepositorioProgramaciones {
  constructor(private readonly bd: Pool) {}

  async listar(establecimientoId?: string) {
    const { rows } = await this.bd.query<DatosProgramacion>(
      `SELECT ${COLUMNAS_PROGRAMACION} FROM programaciones WHERE $1::text IS NULL OR establecimiento_id = $1`,
      [establecimientoId ?? null]);
    return rows.map((f) => Programacion.restaurar(f));
  }

  async buscarPorId(id: string) {
    const { rows } = await this.bd.query<DatosProgramacion>(`SELECT ${COLUMNAS_PROGRAMACION} FROM programaciones WHERE id = $1`, [id]);
    return rows[0] ? Programacion.restaurar(rows[0]) : null;
  }

  /** RAD-09 en una transacción: si algo falla, ni la programación ni sus cupos cambian. */
  async guardar(programacion: Programacion, ahora: Date) {
    const p = programacion.instantanea();
    const cupos = programacion.cuposDesde(ahora);
    const cliente = await this.bd.connect();
    try {
      await cliente.query('BEGIN');
      await cliente.query('INSERT INTO ofertas VALUES ($1, $2) ON CONFLICT DO NOTHING', [p.establecimientoId, p.especialidadId]);
      await cliente.query(
        `INSERT INTO programaciones (id, establecimiento_id, especialidad_id, medico, consultorio, dias, hora_inicio, hora_fin, duracion_min, activa, actualizada_en)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now())
         ON CONFLICT (id) DO UPDATE SET medico = $4, consultorio = $5, dias = $6, hora_inicio = $7, hora_fin = $8,
           duracion_min = $9, activa = $10, actualizada_en = now()`,
        [p.id, p.establecimientoId, p.especialidadId, p.medico, p.consultorio, p.dias, p.horaInicio, p.horaFin, p.duracionMin, p.activa]);
      // 1) Médico y consultorio nuevos en todos los cupos futuros (también en los que ya tienen cita).
      await cliente.query(
        'UPDATE cupos SET medico = $2, consultorio = $3 WHERE programacion_id = $1 AND fecha_hora > $4',
        [p.id, p.medico, p.consultorio, ahora]);
      // 2) Los cupos libres que ya no están en el horario se anulan.
      await cliente.query(
        `UPDATE cupos SET estado = 'ANULADO' WHERE programacion_id = $1 AND estado = 'DISPONIBLE' AND fecha_hora > $2
           AND NOT (id = ANY($3::text[]))`,
        [p.id, ahora, cupos.map((c) => c.id)]);
      // 3) Los del horario nuevo se crean, o se reactivan si estaban anulados.
      for (let i = 0; i < cupos.length; i += 500) {
        const lote = cupos.slice(i, i + 500);
        await cliente.query(
          `INSERT INTO cupos (id, establecimiento_id, especialidad_id, consultorio, medico, fecha_hora, duracion_min, estado, programacion_id)
           SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::timestamptz[], $7::int[], $8::text[], $9::text[])
           ON CONFLICT (id) DO UPDATE SET estado = 'DISPONIBLE' WHERE cupos.estado = 'ANULADO' AND cupos.fecha_hora > $10`,
          [lote.map((c) => c.id), lote.map((c) => c.establecimientoId), lote.map((c) => c.especialidadId),
            lote.map((c) => c.consultorio), lote.map((c) => c.medico), lote.map((c) => c.fechaHora),
            lote.map((c) => c.duracionMin), lote.map((c) => c.estado), lote.map((c) => c.programacionId), ahora]);
      }
      await cliente.query('COMMIT');
    } catch (e) {
      await cliente.query('ROLLBACK');
      throw e;
    } finally {
      cliente.release();
    }
    return (await this.uso([p.id], ahora)).get(p.id)!;
  }

  async uso(ids: string[], ahora: Date) {
    const uso = new Map<string, UsoProgramacion>(ids.map((id) => [id, { cuposLibres: 0, citasReservadas: 0 }]));
    if (!ids.length) return uso;
    const { rows } = await this.bd.query<{ id: string; libres: number; reservadas: number }>(
      `SELECT c.programacion_id AS id,
         count(*) FILTER (WHERE c.estado = 'DISPONIBLE')::int AS libres,
         count(ci.id)::int AS reservadas
       FROM cupos c LEFT JOIN citas ci ON ci.cupo_id = c.id AND ci.estado = 'RESERVADA'
       WHERE c.programacion_id = ANY($1::text[]) AND c.fecha_hora > $2 AND c.fecha_hora < $3
       GROUP BY c.programacion_id`,
      [ids, ahora, sumarDias(ahora, DIAS_DE_CUPOS)]);
    for (const f of rows) uso.set(f.id, { cuposLibres: f.libres, citasReservadas: f.reservadas });
    return uso;
  }
}

/** Spec 010 · RAD-01: cifras del resumen en dos consultas agregadas. */
export class ResumenAdminPostgres implements RepositorioResumenAdmin {
  constructor(private readonly bd: Pool) {}

  async resumen(hoy: string, ahora: Date) {
    const inicio = inicioDelDiaEnLima(hoy);
    const fin7 = sumarDias(inicio, 7);
    const { rows: [c] } = await this.bd.query<Record<string, number>>(
      `SELECT
         count(*) FILTER (WHERE ci.dia_lima = $1 AND ci.estado <> 'CANCELADA')::int AS citas,
         count(*) FILTER (WHERE ci.dia_lima = $1 AND ci.estado = 'RESERVADA' AND ci.llegada_en IS NULL)::int AS "porLlegar",
         count(*) FILTER (WHERE ci.dia_lima = $1 AND ci.estado = 'RESERVADA' AND ci.llegada_en IS NOT NULL)::int AS "enEspera",
         count(*) FILTER (WHERE ci.dia_lima = $1 AND ci.estado = 'ATENDIDA')::int AS atendidas,
         count(*) FILTER (WHERE ci.dia_lima = $1 AND ci.estado = 'CANCELADA')::int AS canceladas,
         count(*) FILTER (WHERE ci.estado = 'RESERVADA' AND c.fecha_hora >= $2 AND c.fecha_hora < $3)::int AS proximos
       FROM citas ci JOIN cupos c ON c.id = ci.cupo_id
       WHERE ci.dia_lima BETWEEN $1::date AND $1::date + 7`,
      [hoy, ahora, fin7]);
    const { rows: ocupacion } = await this.bd.query<{ establecimientoId: string; cupos: number; ocupados: number }>(
      `SELECT establecimiento_id AS "establecimientoId", count(*)::int AS cupos,
         count(*) FILTER (WHERE estado = 'OCUPADO')::int AS ocupados
       FROM cupos WHERE estado <> 'ANULADO' AND fecha_hora >= $1 AND fecha_hora < $2
       GROUP BY establecimiento_id`,
      [inicio, fin7]);
    return {
      hoy: { citas: c.citas, porLlegar: c.porLlegar, enEspera: c.enEspera, atendidas: c.atendidas, canceladas: c.canceladas },
      proximos7Dias: c.proximos,
      ocupacion,
    };
  }
}
