import { createHash, randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { diaEnLima } from '../shared/dominio/fecha-lima';
import type { Cache } from '../shared/dominio/cache';
import { claveCuposDelDia } from '../modules/citas/infraestructura/cache-cupos';
import { Medico } from '../modules/citas/dominio/medico';
import { planificarCupos, TipoTurno } from '../modules/citas/dominio/turnos';
import { OFERTAS } from './semilla';

/**
 * Citas de demostración del día (opcional, CITAS_DEMO=true).
 *
 * Para que la admisión y el portal del personal nunca se vean vacíos en una exposición,
 * cada día se reservan algunos cupos del Hospital Regional y de Huanta para pacientes ficticios.
 * Su estado depende de la hora: las citas que ya pasaron quedan atendidas (o como "no llegó"),
 * las cercanas a la hora actual quedan en espera y las demás por llegar.
 * Todo es ficticio (constitución, P6) y es idempotente: los ids salen del cupo, así que repetirlo no duplica nada.
 */

/** Pacientes ficticios para las citas de demostración. Contraseña: Hampi2026. */
export const PACIENTES_DEMO = [
  { dni: '70000101', nombres: 'Rosa', apellidoPaterno: 'Ayala', apellidoMaterno: 'Pariona' },
  { dni: '70000102', nombres: 'Juan Carlos', apellidoPaterno: 'Mendoza', apellidoMaterno: 'Tito' },
  { dni: '70000103', nombres: 'Lucía', apellidoPaterno: 'Gómez', apellidoMaterno: 'Palomino' },
  { dni: '70000104', nombres: 'Pedro', apellidoPaterno: 'Sulca', apellidoMaterno: 'Rojas' },
  { dni: '70000105', nombres: 'Ana', apellidoPaterno: 'Prado', apellidoMaterno: 'Vargas' },
  { dni: '70000106', nombres: 'Carmen', apellidoPaterno: 'Huaycha', apellidoMaterno: 'Llamocca' },
  { dni: '70000107', nombres: 'Miguel', apellidoPaterno: 'Ccente', apellidoMaterno: 'Yupanqui' },
  { dni: '70000108', nombres: 'Flor', apellidoPaterno: 'Janampa', apellidoMaterno: 'Quispe' },
  { dni: '70000109', nombres: 'Víctor', apellidoPaterno: 'Cárdenas', apellidoMaterno: 'Huamaní' },
  { dni: '70000110', nombres: 'Elena', apellidoPaterno: 'Bautista', apellidoMaterno: 'Ore' },
  { dni: '70000111', nombres: 'Raúl', apellidoPaterno: 'Tenorio', apellidoMaterno: 'Medina' },
  { dni: '70000112', nombres: 'Silvia', apellidoPaterno: 'Lapa', apellidoMaterno: 'Curo' },
  // Spec 013: pacientes de la agenda de la médica demo (Dra. Rocío Quispe, Medicina general del H. Regional).
  { dni: '70000113', nombres: 'Teodoro', apellidoPaterno: 'Mancilla', apellidoMaterno: 'Gálvez' },
  { dni: '70000114', nombres: 'Norma', apellidoPaterno: 'Chuchón', apellidoMaterno: 'Ramos' },
  { dni: '70000115', nombres: 'Julián', apellidoPaterno: 'Allcca', apellidoMaterno: 'Pillaca' },
  { dni: '70000116', nombres: 'Gloria', apellidoPaterno: 'Tucno', apellidoMaterno: 'Ayme' },
  { dni: '70000117', nombres: 'Wilber', apellidoPaterno: 'Ccorahua', apellidoMaterno: 'Soto' },
  { dni: '70000118', nombres: 'Delia', apellidoPaterno: 'Huancahuari', apellidoMaterno: 'Mitma' },
];

/** Spec 013: médico demo y posiciones (de sus cupos del día) que se reservan para su agenda. */
const MEDICO_DEMO = 'med-rquispe';
const POSICIONES_MEDICO = [1, 3, 4, 7, 10, 13];
const PRIMER_PACIENTE_MEDICO = 12;
/** Atenciones de ejemplo para las citas de demostración que ya se atendieron. */
const ATENCIONES_DEMO = [
  { motivo: 'Tos y dolor de garganta desde hace 3 días', diagnosticos: [{ codigo: 'J06.9', descripcion: 'Infección aguda de las vías respiratorias superiores' }], indicaciones: 'Paracetamol 500 mg cada 8 horas por 3 días. Abundantes líquidos. Volver si hay fiebre alta o dificultad para respirar.', signos: { presionSistolica: 115, presionDiastolica: 75, temperatura: 37.8, frecuenciaCardiaca: 84, saturacion: 96, pesoKg: 68, tallaCm: 165 }, control: null },
  { motivo: 'Control de presión arterial', diagnosticos: [{ codigo: 'I10', descripcion: 'Hipertensión esencial (primaria)' }], indicaciones: 'Continuar enalapril 10 mg cada 12 horas. Dieta baja en sal. Caminar 30 minutos al día.', signos: { presionSistolica: 142, presionDiastolica: 90, temperatura: 36.5, frecuenciaCardiaca: 78, saturacion: 97, pesoKg: 81, tallaCm: 162 }, control: 30 },
  { motivo: 'Dolor en la boca del estómago después de comer', diagnosticos: [{ codigo: 'K29.7', descripcion: 'Gastritis' }], indicaciones: 'Omeprazol 20 mg en ayunas por 14 días. Evitar ají, café y comidas muy grasosas.', signos: { presionSistolica: 118, presionDiastolica: 72, temperatura: 36.6, frecuenciaCardiaca: 72, saturacion: 98, pesoKg: 59, tallaCm: 154 }, control: 14 },
];

/** Horarios del día que se reservan por servicio (índices de los 15 cupos de 08:00 a 12:40). */
const HORARIOS_DEMO = { hra: [0, 2, 3, 6, 7, 10, 12], hah: [0, 3, 7, 11] } as const;
/** Hospital Regional usa los pacientes 0..6 y Huanta los 7..10: nadie tiene dos citas de la misma especialidad el mismo día (RN-02). */
const DESPLAZAMIENTO = { hra: 0, hah: 7 } as const;
const MINUTOS_TOLERANCIA = 20;

const hash = (texto: string) => createHash('sha256').update(texto).digest('hex');
/** uuid determinista a partir de un texto, para que repetir la siembra no duplique citas. */
const uuidDe = (texto: string) => {
  const h = hash(texto);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

type Estado = { estado: 'RESERVADA' | 'ATENDIDA'; llegadaEn: Date | null };

/** Estado de una cita de demostración según la hora actual. */
export function estadoDemo(fechaHora: Date, ahora: Date, n: number): Estado {
  const minutos = (ahora.getTime() - fechaHora.getTime()) / 60000;
  const antes = (min: number) => new Date(fechaHora.getTime() - min * 60000);
  if (minutos > MINUTOS_TOLERANCIA) {
    // Ya pasó: casi todas se atendieron; una de cada cuatro no llegó.
    return n % 4 === 3 ? { estado: 'RESERVADA', llegadaEn: null } : { estado: 'ATENDIDA', llegadaEn: antes(12) };
  }
  if (minutos > -60) {
    // Cerca de la hora: el paciente ya llegó y espera su turno (si es muy pronto, todavía no).
    return minutos > -25 || n % 2 === 0 ? { estado: 'RESERVADA', llegadaEn: new Date(Math.min(ahora.getTime() - 3 * 60000, antes(15).getTime())) } : { estado: 'RESERVADA', llegadaEn: null };
  }
  return { estado: 'RESERVADA', llegadaEn: null };
}

/** Crea las cuentas de los pacientes ficticios (si faltan) y reserva sus citas del día. Devuelve cuántas citas creó. */
export async function sembrarCitasDelDia(bd: Pool, ahora: Date, hashContrasena: string, cache?: Cache): Promise<number> {
  const dia = diaEnLima(ahora);
  const cliente = await bd.connect();
  let creadas = 0;
  try {
    await cliente.query('BEGIN');
    const ids: string[] = [];
    for (const p of PACIENTES_DEMO) {
      const { rows } = await cliente.query<{ id: string }>(
        `INSERT INTO usuarios (id, dni, nombres, apellido_paterno, apellido_materno, fecha_nacimiento, celular, hash_contrasena, rol)
         VALUES ($1, $2, $3, $4, $5, '1990-01-01', '999999999', $6, 'PACIENTE')
         ON CONFLICT (dni) DO UPDATE SET dni = EXCLUDED.dni RETURNING id`,
        [randomUUID(), p.dni, p.nombres, p.apellidoPaterno, p.apellidoMaterno, hashContrasena],
      );
      ids.push(rows[0].id);
    }

    for (const oferta of OFERTAS) {
      const est = oferta.establecimientoId as keyof typeof HORARIOS_DEMO;
      if (!(est in HORARIOS_DEMO)) continue;
      for (const [k, i] of HORARIOS_DEMO[est].entries()) {
        const minutos = 8 * 60 + i * 20;
        const hora = `${String(Math.floor(minutos / 60)).padStart(2, '0')}${String(minutos % 60).padStart(2, '0')}`;
        const cupoId = `${oferta.establecimientoId}-${oferta.especialidadId}-${dia.replaceAll('-', '')}-${hora}`;
        const n = k + DESPLAZAMIENTO[est];
        const fechaHora = new Date(`${dia}T${hora.slice(0, 2)}:${hora.slice(2)}:00-05:00`);
        const { estado, llegadaEn } = estadoDemo(fechaHora, ahora, n);
        const paciente = PACIENTES_DEMO[n % PACIENTES_DEMO.length];
        // Solo si el cupo sigue libre: nunca se le quita un cupo a un paciente real (RN-01, RN-11).
        const r = await cliente.query(
          `INSERT INTO citas (id, codigo, paciente_id, dni_paciente, cupo_id, especialidad_id, dia_lima, estado, notificacion, llegada_en)
           SELECT $1, $2, $3, $4, c.id, c.especialidad_id, $5, $6, 'ENVIADA', $7 FROM cupos c
           WHERE c.id = $8 AND c.estado = 'DISPONIBLE'
           ON CONFLICT DO NOTHING`,
          [uuidDe(`demo-${cupoId}`), `HAMPI-${hash(`demo-${cupoId}`).slice(0, 8).toUpperCase()}`, ids[n % ids.length], paciente.dni,
            dia, estado, llegadaEn, cupoId],
        );
        if (r.rowCount) {
          await cliente.query(`UPDATE cupos SET estado = 'OCUPADO' WHERE id = $1`, [cupoId]);
          creadas++;
        } else {
          // Ya existía: avanza su estado con el paso de las horas (llega, luego se atiende), nunca hacia atrás.
          await cliente.query(
            `UPDATE citas SET estado = $2, llegada_en = COALESCE(llegada_en, $3)
             WHERE id = $1 AND estado = 'RESERVADA' AND ($2 = 'ATENDIDA' OR ($3::timestamptz IS NOT NULL AND llegada_en IS NULL))`,
            [uuidDe(`demo-${cupoId}`), estado, llegadaEn],
          );
        }
      }
      if (cache) await cache.borrar(claveCuposDelDia(oferta.especialidadId, oferta.establecimientoId, dia)).catch(() => undefined);
    }

    // Spec 013: agenda de la médica demo (si hoy tiene turno de consulta y sigue vinculada a su cuenta).
    // El planificador solo crea cupos futuros; si la API arrancó a media tarde, se completan las horas ya pasadas
    // de hoy para que la demo muestre pacientes atendidos (son cupos vencidos: nadie puede reservarlos, RN-09).
    const { rows: [fila] } = await cliente.query(
      `SELECT m.*, t.tipo FROM medicos m JOIN turnos t ON t.medico_id = m.id AND t.dia = $2
       WHERE m.id = $1 AND m.activo AND NOT EXISTS (
         SELECT 1 FROM ausencias a WHERE a.medico_id = m.id AND NOT a.anulada AND $2::date BETWEEN a.desde AND a.hasta)`,
      [MEDICO_DEMO, dia]);
    if (fila) {
      const medico = Medico.restaurar({
        id: fila.id, cmp: fila.cmp, nombres: fila.nombres, dni: fila.dni ? String(fila.dni).trim() : null,
        establecimientoId: fila.establecimiento_id, especialidadId: fila.especialidad_id,
        consultorio: fila.consultorio, duracionMin: fila.duracion_min, activo: fila.activo,
      });
      for (const c of planificarCupos(medico, dia, fila.tipo as TipoTurno, [], []).filter((x) => x.fechaHora <= ahora)) {
        await cliente.query(
          `INSERT INTO cupos (id, establecimiento_id, especialidad_id, consultorio, medico, fecha_hora, duracion_min, estado, medico_id, canal)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'DISPONIBLE', $8, $9) ON CONFLICT (id) DO NOTHING`,
          [c.id, c.establecimientoId, c.especialidadId, c.consultorio, c.medico, c.fechaHora, c.duracionMin, medico.id, c.canal ?? 'WEB']);
      }
    }
    const { rows: cuposMedico } = await cliente.query<{ id: string; fecha_hora: Date; estado: string; medico: string; especialidad_id: string; establecimiento_id: string }>(
      `SELECT c.id, c.fecha_hora, c.estado, c.medico, c.especialidad_id, c.establecimiento_id FROM cupos c
       WHERE c.medico_id = $1 AND (c.fecha_hora AT TIME ZONE 'America/Lima')::date = $2 ORDER BY c.fecha_hora`,
      [MEDICO_DEMO, dia]);
    for (const [k, i] of POSICIONES_MEDICO.entries()) {
      const cupo = cuposMedico[i];
      if (!cupo) continue;
      const n = PRIMER_PACIENTE_MEDICO + k;
      const paciente = PACIENTES_DEMO[n];
      const { estado, llegadaEn } = estadoDemo(cupo.fecha_hora, ahora, k);
      const citaId = uuidDe(`demo-${cupo.id}`);
      const r = await cliente.query(
        `INSERT INTO citas (id, codigo, paciente_id, dni_paciente, cupo_id, especialidad_id, dia_lima, estado, notificacion, llegada_en)
         SELECT $1, $2, $3, $4, c.id, c.especialidad_id, $5, $6, 'ENVIADA', $7 FROM cupos c
         WHERE c.id = $8 AND c.estado = 'DISPONIBLE'
         ON CONFLICT DO NOTHING`,
        [citaId, `HAMPI-${hash(`demo-${cupo.id}`).slice(0, 8).toUpperCase()}`, ids[n], paciente.dni, dia, estado, llegadaEn, cupo.id]);
      if (r.rowCount) {
        await cliente.query(`UPDATE cupos SET estado = 'OCUPADO' WHERE id = $1`, [cupo.id]);
        creadas++;
      } else {
        await cliente.query(
          `UPDATE citas SET estado = $2, llegada_en = COALESCE(llegada_en, $3)
           WHERE id = $1 AND estado = 'RESERVADA' AND ($2 = 'ATENDIDA' OR ($3::timestamptz IS NOT NULL AND llegada_en IS NULL))`,
          [citaId, estado, llegadaEn]);
      }
      // Las que ya se atendieron llevan su registro de atención, para que la demo del médico tenga historial.
      if (estado === 'ATENDIDA') {
        const a = ATENCIONES_DEMO[k % ATENCIONES_DEMO.length];
        await cliente.query(
          `INSERT INTO atenciones (cita_id, medico_id, medico, paciente_id, especialidad_id, establecimiento_id, fecha_hora, registrada_en,
             motivo, signos, diagnosticos, indicaciones, proximo_control_dias)
           SELECT ci.id, $2, $3, ci.paciente_id, $4, $5, $6, $6::timestamptz + interval '15 minutes', $7, $8, $9, $10, $11
           FROM citas ci WHERE ci.id = $1 AND ci.estado = 'ATENDIDA'
           ON CONFLICT DO NOTHING`,
          [citaId, MEDICO_DEMO, cupo.medico, cupo.especialidad_id, cupo.establecimiento_id, cupo.fecha_hora, a.motivo,
            JSON.stringify(a.signos), JSON.stringify(a.diagnosticos), a.indicaciones, a.control]);
      }
    }
    if (cache && cuposMedico[0]) {
      await cache.borrar(claveCuposDelDia(cuposMedico[0].especialidad_id, cuposMedico[0].establecimiento_id, dia)).catch(() => undefined);
    }
    await cliente.query('COMMIT');
    return creadas;
  } catch (e) {
    await cliente.query('ROLLBACK');
    throw e;
  } finally {
    cliente.release();
  }
}
