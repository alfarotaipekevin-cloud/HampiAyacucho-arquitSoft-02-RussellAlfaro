import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { COLUMNAS_PROGRAMACION, PlanificadorAgenda, Programacion, TurnosPostgresRepository } from '../modules/citas';
import type { DatosCupo, DatosMedico, DatosProgramacion, Especialidad, Establecimiento, TipoTurno, Turno } from '../modules/citas';
import { diaEnLima } from '../shared/dominio/fecha-lima';
import { diaIsoDe } from '../modules/citas/dominio/programacion';
import { diasDelMes, mesDe, moverDia } from '../modules/citas/dominio/turnos';
import type { Rol } from '../shared/dominio/usuario-autenticado';

// Datos de prueba de la spec 004, §6. Todo es ficticio (constitución, P6).

export const ESPECIALIDADES: Especialidad[] = [
  { id: 'mg', nombre: 'Medicina general' },
  { id: 'ped', nombre: 'Pediatría' },
  { id: 'gin', nombre: 'Ginecología' },
  { id: 'car', nombre: 'Cardiología' },
  { id: 'odo', nombre: 'Odontología' },
];

export const ESTABLECIMIENTOS: Establecimiento[] = [
  { id: 'hra', nombre: 'Hospital Regional de Ayacucho "Miguel Ángel Mariscal Llerena"', nombreCorto: 'H. Regional Ayacucho', nivel: 'II-2', provincia: 'Huamanga', direccion: 'Av. Independencia 355, Ayacucho' },
  { id: 'hah', nombre: 'Hospital de Apoyo de Huanta', nombreCorto: 'H. Apoyo Huanta', nivel: 'II-1', provincia: 'Huanta', direccion: 'Jr. Saenz Peña s/n, Huanta' },
  { id: 'csjb', nombre: 'Centro de Salud San Juan Bautista', nombreCorto: 'C.S. San Juan Bautista', nivel: 'I-3', provincia: 'Huamanga', direccion: 'Jr. Las Retamas s/n, San Juan Bautista' },
  { id: 'csca', nombre: 'Centro de Salud Carmen Alto', nombreCorto: 'C.S. Carmen Alto', nivel: 'I-3', provincia: 'Huamanga', direccion: 'Plaza principal s/n, Carmen Alto' },
];

/** Qué atiende cada establecimiento, con su consultorio y un médico ficticio. */
export const OFERTAS = [
  { establecimientoId: 'hra', especialidadId: 'mg', consultorio: 'Consultorio 1', medico: 'Dr. Luis Gutiérrez' },
  { establecimientoId: 'hra', especialidadId: 'ped', consultorio: 'Consultorio 3', medico: 'Dra. Ana Torres' },
  { establecimientoId: 'hra', especialidadId: 'gin', consultorio: 'Consultorio 5', medico: 'Dra. Carmen Rojas' },
  { establecimientoId: 'hra', especialidadId: 'car', consultorio: 'Consultorio 8', medico: 'Dr. Jorge Medina' },
  { establecimientoId: 'hah', especialidadId: 'mg', consultorio: 'Consultorio 1', medico: 'Dr. Raúl Palomino' },
  { establecimientoId: 'hah', especialidadId: 'ped', consultorio: 'Consultorio 2', medico: 'Dra. Silvia Huaraca' },
  { establecimientoId: 'hah', especialidadId: 'gin', consultorio: 'Consultorio 4', medico: 'Dra. Elena Bautista' },
  { establecimientoId: 'csjb', especialidadId: 'mg', consultorio: 'Consultorio 1', medico: 'Dr. Pedro Ayala' },
  { establecimientoId: 'csjb', especialidadId: 'odo', consultorio: 'Consultorio 2', medico: 'Dra. Lucía Vargas' },
  { establecimientoId: 'csca', especialidadId: 'mg', consultorio: 'Consultorio 1', medico: 'Dr. Martín Cisneros' },
  { establecimientoId: 'csca', especialidadId: 'odo', consultorio: 'Consultorio 2', medico: 'Dr. Iván Quispe' },
];

/** Cuentas de otros roles, que en esta etapa se crean por seed (RI-13). Contraseña: Hampi2026. */
export const USUARIOS_DEMO: { dni: string; nombres: string; apellidoPaterno: string; apellidoMaterno: string; rol: Rol }[] = [
  { dni: '70000099', nombres: 'Personal de Salud', apellidoPaterno: 'Demo', apellidoMaterno: 'Hampi', rol: 'PERSONAL_SALUD' },
  { dni: '70000096', nombres: 'Personal Huanta', apellidoPaterno: 'Demo', apellidoMaterno: 'Hampi', rol: 'PERSONAL_SALUD' },
  { dni: '70000098', nombres: 'Especialista', apellidoPaterno: 'Geresa', apellidoMaterno: 'Demo', rol: 'ESPECIALISTA_GERESA' },
  { dni: '70000097', nombres: 'Administrador', apellidoPaterno: 'Hampi', apellidoMaterno: 'Demo', rol: 'ADMINISTRADOR' },
  // Spec 013: médica demo, vinculada a "Dra. Rocío Quispe Huamán" (Medicina general, H. Regional).
  { dni: '70000094', nombres: 'Rocío', apellidoPaterno: 'Quispe', apellidoMaterno: 'Huamán', rol: 'MEDICO' },
];
export const CONTRASENA_DEMO = 'Hampi2026';

/** Spec 007 · RA-01: dónde trabaja cada cuenta del personal de salud. */
export const PERSONAL_DEMO = [
  { dni: '70000099', establecimientoId: 'hra' },
  { dni: '70000096', establecimientoId: 'hah' },
];

/**
 * Spec 010: horario inicial de cada oferta (lunes a sábado, 08:00 a 13:00, citas de 20 minutos).
 * Su id es "<establecimiento>-<especialidad>", el mismo prefijo que ya tenían los cupos sembrados.
 * Después el administrador puede cambiarlo desde la web; la semilla nunca lo sobrescribe.
 */
export const PROGRAMACIONES_SEMILLA: DatosProgramacion[] = OFERTAS.map((o) => ({
  id: `${o.establecimientoId}-${o.especialidadId}`,
  establecimientoId: o.establecimientoId,
  especialidadId: o.especialidadId,
  medico: o.medico,
  consultorio: o.consultorio,
  dias: [1, 2, 3, 4, 5, 6],
  horaInicio: '08:00',
  horaFin: '13:00',
  duracionMin: 20,
  activa: true,
}));
const IDS_SEMILLA = new Set(PROGRAMACIONES_SEMILLA.map((p) => p.id));

/**
 * Cupos de las programaciones activas desde el día de "desde" hasta 30 días después (RN-06).
 * Los ids son deterministas (programación + día + hora), así que volver a sembrar no duplica nada.
 * En los horarios de la semilla, uno de cada cuatro cupos ya está OCUPADO, para que la demo se vea real.
 */
export function generarCupos(desde: Date, programaciones: DatosProgramacion[] = PROGRAMACIONES_SEMILLA): DatosCupo[] {
  return programaciones.flatMap((p) => Programacion.restaurar(p).cuposDesde(desde, (i) =>
    IDS_SEMILLA.has(p.id) && i % 4 === 1 ? 'OCUPADO' : 'DISPONIBLE'));
}

/** Siembra PostgreSQL de forma idempotente (ON CONFLICT DO NOTHING). */
export async function sembrarPostgres(bd: Pool, ahora: Date, hashContrasenaDemo: () => Promise<string>) {
  const cliente = await bd.connect();
  try {
    await cliente.query('BEGIN');
    for (const e of ESPECIALIDADES) {
      await cliente.query('INSERT INTO especialidades (id, nombre) VALUES ($1, $2) ON CONFLICT DO NOTHING', [e.id, e.nombre]);
    }
    for (const e of ESTABLECIMIENTOS) {
      await cliente.query(
        `INSERT INTO establecimientos (id, nombre, nombre_corto, nivel, provincia, direccion)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
        [e.id, e.nombre, e.nombreCorto, e.nivel, e.provincia, e.direccion],
      );
    }
    for (const o of OFERTAS) {
      await cliente.query('INSERT INTO ofertas VALUES ($1, $2) ON CONFLICT DO NOTHING', [o.establecimientoId, o.especialidadId]);
    }
    for (const p of PROGRAMACIONES_SEMILLA) {
      await cliente.query(
        `INSERT INTO programaciones (id, establecimiento_id, especialidad_id, medico, consultorio, dias, hora_inicio, hora_fin, duracion_min, activa)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT DO NOTHING`,
        [p.id, p.establecimientoId, p.especialidadId, p.medico, p.consultorio, p.dias, p.horaInicio, p.horaFin, p.duracionMin, p.activa],
      );
    }

    // Los horarios vigentes son los de la base (el administrador pudo cambiarlos), no los de la semilla.
    const { rows: programaciones } = await cliente.query<DatosProgramacion>(`SELECT ${COLUMNAS_PROGRAMACION} FROM programaciones WHERE activa`);
    const cupos = generarCupos(ahora, programaciones);
    for (let i = 0; i < cupos.length; i += 500) {
      const lote = cupos.slice(i, i + 500);
      await cliente.query(
        `INSERT INTO cupos (id, establecimiento_id, especialidad_id, consultorio, medico, fecha_hora, duracion_min, estado, programacion_id)
         SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::timestamptz[], $7::int[], $8::text[], $9::text[])
         ON CONFLICT DO NOTHING`,
        [lote.map((c) => c.id), lote.map((c) => c.establecimientoId), lote.map((c) => c.especialidadId),
          lote.map((c) => c.consultorio), lote.map((c) => c.medico), lote.map((c) => c.fechaHora),
          lote.map((c) => c.duracionMin), lote.map((c) => c.estado), lote.map((c) => c.programacionId ?? null)],
      );
    }

    const hash = await hashContrasenaDemo();
    for (const u of USUARIOS_DEMO) {
      await cliente.query(
        `INSERT INTO usuarios (id, dni, nombres, apellido_paterno, apellido_materno, fecha_nacimiento, celular, hash_contrasena, rol)
         VALUES ($1, $2, $3, $4, $5, '1988-08-08', '999999999', $6, $7) ON CONFLICT (dni) DO NOTHING`,
        [randomUUID(), u.dni, u.nombres, u.apellidoPaterno, u.apellidoMaterno, hash, u.rol],
      );
    }
    for (const p of PERSONAL_DEMO) {
      await cliente.query('INSERT INTO personal_establecimiento VALUES ($1, $2) ON CONFLICT DO NOTHING', [p.dni, p.establecimientoId]);
    }
    await cliente.query('COMMIT');
  } catch (e) {
    await cliente.query('ROLLBACK');
    throw e;
  } finally {
    cliente.release();
  }
  // Spec 012: médicos, rol base y cupos de la ventana (cada vez que se siembra entran los días nuevos).
  await sembrarTurnosPostgres(bd, ahora);
}

/**
 * Spec 012: médicos del rol de turnos (ficticios). Usan consultorios propios (10 a 13)
 * para no cruzarse con los horarios fijos de la spec 010 (RT-05).
 */
export const MEDICOS_SEMILLA: DatosMedico[] = [
  { id: 'med-rquispe', cmp: '045821', nombres: 'Dra. Rocío Quispe Huamán', dni: '70000094', establecimientoId: 'hra', especialidadId: 'mg', consultorio: 'Consultorio 11', duracionMin: 20, activo: true },
  { id: 'med-acardenas', cmp: '038112', nombres: 'Dr. Alberto Cárdenas Ruiz', dni: null, establecimientoId: 'hra', especialidadId: 'mg', consultorio: 'Consultorio 12', duracionMin: 20, activo: true },
  { id: 'med-hpariona', cmp: '052233', nombres: 'Dr. Henry Pariona Sulca', dni: null, establecimientoId: 'hra', especialidadId: 'ped', consultorio: 'Consultorio 13', duracionMin: 20, activo: true },
  { id: 'med-mccahuana', cmp: '049907', nombres: 'Dra. Maribel Ccahuana Tineo', dni: null, establecimientoId: 'hah', especialidadId: 'mg', consultorio: 'Consultorio 10', duracionMin: 20, activo: true },
];

/**
 * Rol base de la semilla, como un rol mensual típico: de lunes a viernes cada médico alterna semanas
 * de mañana y de tarde; el Dr. Cárdenas hace una guardia diurna el primer sábado; el Dr. Pariona hace
 * una guardia nocturna el viernes de la tercera semana (y el sábado descansa, RT-07). Domingos libres.
 * Todos quedan por debajo de 150 horas al mes (RT-06).
 */
export function tipoTurnoSemilla(k: number, dia: string): TipoTurno {
  const iso = diaIsoDe(dia);
  const numero = Number(dia.slice(8));
  const semana = Math.floor((numero - 1) / 7);
  if (iso === 7) return 'L';
  if (iso === 6) return k === 1 && numero <= 7 ? 'GD' : 'L';
  if (k === 2 && iso === 5 && semana === 2) return 'GN';
  return (semana + k) % 2 === 0 ? 'M' : 'T';
}

/** Turnos de la semilla del mes de `desde` y del siguiente. */
export function turnosSemilla(desde: Date): Turno[] {
  const mes = mesDe(diaEnLima(desde));
  const siguiente = mesDe(moverDia(`${mes}-28`, 7));
  return [mes, siguiente].flatMap((m) => diasDelMes(m)).flatMap((dia) =>
    MEDICOS_SEMILLA.map((medico, k) => ({ medicoId: medico.id, dia, tipo: tipoTurnoSemilla(k, dia) })));
}

/** Siembra médicos y rol base (sin pisar lo que cambió el administrador) y materializa los cupos de la ventana. */
export async function sembrarTurnosPostgres(bd: Pool, ahora: Date) {
  const repo = new TurnosPostgresRepository(bd);
  for (const m of MEDICOS_SEMILLA) {
    await bd.query(
      `INSERT INTO medicos (id, cmp, nombres, dni, establecimiento_id, especialidad_id, consultorio, duracion_min, activo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT DO NOTHING`,
      [m.id, m.cmp, m.nombres, m.dni, m.establecimientoId, m.especialidadId, m.consultorio, m.duracionMin, m.activo]);
  }
  const turnos = turnosSemilla(ahora);
  await bd.query(
    `INSERT INTO turnos (medico_id, dia, tipo) SELECT * FROM unnest($1::text[], $2::date[], $3::text[]) ON CONFLICT DO NOTHING`,
    [turnos.map((t) => t.medicoId), turnos.map((t) => t.dia), turnos.map((t) => t.tipo)]);
  await new PlanificadorAgenda(repo, { ahora: () => ahora }).sincronizarTodos();
}

