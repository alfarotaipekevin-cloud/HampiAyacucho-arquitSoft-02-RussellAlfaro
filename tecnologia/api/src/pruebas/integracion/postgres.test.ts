import { randomUUID } from 'node:crypto';
import { AddressInfo } from 'node:net';
import { Server } from 'node:http';
import { Pool } from 'pg';
import { crearApp, Infraestructura } from '../../app';
import { migrar } from '../../db/migrador';
import { sembrarPostgres } from '../../db/semilla';
import { sembrarCitasDelDia } from '../../db/citas-demo';
import { crearInfraestructuraPostgres } from '../../infraestructura';
import { Cita } from '../../modules/citas/dominio/cita';
import { AtencionesPostgresRepository, CitasPostgresRepository, CuposPostgresRepository, PersonalPostgresRepository } from '../../modules/citas';
import { Atencion } from '../../modules/citas/dominio/atencion';
import { diaEnLima } from '../../shared/dominio/fecha-lima';
import { Dni } from '../../shared/dominio/dni';
import { DATOS_JOSE, DATOS_MARIA, entrar, llamar } from '../ayudantes';

// Pruebas de integración: API + PostgreSQL + simuladores reales (docker compose).
// BORRAN las tablas de usuarios y citas: solo se ejecutan contra una base desechable.
//   INTEGRACION_BD_DESECHABLE=true DATABASE_URL=... PIDE_URL=... SMS_URL=... npm run test:integracion

const env = process.env;
if (env.INTEGRACION_BD_DESECHABLE !== 'true' || !env.DATABASE_URL) {
  throw new Error('Define INTEGRACION_BD_DESECHABLE=true y DATABASE_URL (base de pruebas) para las pruebas de integración');
}
const SMS_URL = env.SMS_URL ?? 'http://localhost:4002';

describe('Integración con PostgreSQL y simuladores', () => {
  let bd: Pool;
  let infra: Infraestructura;
  let servidor: Server;
  let url: string;

  beforeAll(async () => {
    bd = new Pool({ connectionString: env.DATABASE_URL });
    await migrar(bd);
    await bd.query('TRUNCATE atenciones, citas, codigos_recuperacion, usuarios');
    // Sin citas, ningún cupo queda ocupado: así las ejecuciones anteriores no se acumulan.
    await bd.query(`UPDATE cupos SET estado = 'DISPONIBLE' WHERE estado = 'OCUPADO'`);
    infra = await crearInfraestructuraPostgres({
      jwtSecreto: 'secreto-de-integracion-con-mas-de-32-caracteres',
      pide: { url: env.PIDE_URL ?? 'http://localhost:4001', usuario: env.PIDE_USUARIO ?? '40000000', password: env.PIDE_PASSWORD ?? 'clave-entidad' },
      sms: { url: SMS_URL, apiKey: env.SMS_API_KEY ?? 'clave-sms-local' },
      costoBcrypt: 4,
    }, bd);
    servidor = await new Promise((listo) => {
      const s = crearApp(infra).listen(0, () => listo(s));
    });
    url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise((fin) => servidor.close(fin));
    await bd.end();
  });

  /** Primer cupo libre de mañana en adelante para una oferta. */
  const cupoLibre = async (token: string, especialidadId: string, establecimientoId: string, saltar = 0) => {
    const consulta = `especialidadId=${especialidadId}&establecimientoId=${establecimientoId}`;
    const fechas = (await llamar(url, 'GET', `/api/v1/citas/cupos/fechas?${consulta}`, undefined, token)).cuerpo as string[];
    const cupos = (await llamar(url, 'GET', `/api/v1/citas/cupos?${consulta}&fecha=${fechas[1 + saltar]}`, undefined, token)).cuerpo;
    return cupos[0].id as string;
  };

  test('las migraciones son idempotentes', async () => {
    expect(await migrar(bd)).toEqual([]);
  });

  test('flujo completo: crear cuenta con RENIEC simulado, reservar y recibir el SMS (CA-002-1, CA-005-1, CA-005-2)', async () => {
    await fetch(`${SMS_URL}/v1/mensajes`, { method: 'DELETE' });
    const token = await entrar(url, DATOS_MARIA);

    const cupoId = await cupoLibre(token, 'ped', 'hra');
    const reserva = await llamar(url, 'POST', '/api/v1/citas', { cupoId }, token);
    expect(reserva.estado).toBe(201);
    expect(reserva.cuerpo.notificacion).toBe('ENVIADA');

    const bandeja = await (await fetch(`${SMS_URL}/v1/mensajes?telefono=%2B51987654321`)).json();
    expect(bandeja.some((m: any) => m.texto.includes(reserva.cuerpo.codigo))).toBeTruthy();

    const mias = await llamar(url, 'GET', '/api/v1/citas/mias', undefined, token);
    expect(mias.cuerpo.map((c: any) => c.codigo)).toEqual([reserva.cuerpo.codigo]);

    const { rows } = await bd.query('SELECT hash_contrasena FROM usuarios WHERE dni = $1', ['70000001']);
    expect(rows[0].hash_contrasena).toMatch(/^\$2[aby]\$/);
  });

  test('HU11 con PostgreSQL y el SMS real: el código llega a la bandeja y cambia la contraseña (CA-002-10)', async () => {
    await entrar(url, DATOS_JOSE);
    await fetch(`${SMS_URL}/v1/mensajes`, { method: 'DELETE' });
    const solicitud = await llamar(url, 'POST', '/api/v1/identidad/recuperacion', { numeroDocumento: DATOS_JOSE.dni });
    expect(solicitud.estado).toBe(202);
    expect(solicitud.cuerpo.celular).toBe('*****5678');

    const bandeja = await (await fetch(`${SMS_URL}/v1/mensajes?telefono=%2B51912345678`)).json();
    const codigo = bandeja.map((m: any) => /\b(\d{6})\b/.exec(m.texto)?.[1]).find(Boolean);
    expect(codigo).toMatch(/^\d{6}$/);
    const { rows } = await bd.query('SELECT hash_codigo FROM codigos_recuperacion cr JOIN usuarios u ON u.id = cr.usuario_id WHERE u.dni = $1', [DATOS_JOSE.dni]);
    expect(rows[0].hash_codigo).not.toBe(codigo);

    const nueva = 'NuevaClave2026';
    const confirmar = await llamar(url, 'POST', '/api/v1/identidad/recuperacion/confirmar', { numeroDocumento: DATOS_JOSE.dni, codigo, nuevaContrasena: nueva });
    expect(confirmar.estado).toBe(204);
    expect((await bd.query('SELECT count(*)::int AS total FROM codigos_recuperacion')).rows[0].total).toBe(0);
    const sesion = await llamar(url, 'POST', '/api/v1/identidad/sesion', { numeroDocumento: DATOS_JOSE.dni, contrasena: nueva });
    expect(sesion.estado).toBe(200);

    // Las pruebas siguientes entran con la contraseña de DATOS_JOSE: se restituye.
    await bd.query('UPDATE usuarios SET hash_contrasena = $2 WHERE dni = $1', [DATOS_JOSE.dni, await infra.hasheador.hashear(DATOS_JOSE.contrasena)]);
  });

  test('CA-005-5: dos pacientes piden el mismo cupo a la vez y solo uno lo obtiene', async () => {
    const maria = await entrar(url, DATOS_MARIA);
    const jose = await entrar(url, DATOS_JOSE);
    const cupoId = await cupoLibre(maria, 'mg', 'hra');
    const respuestas = await Promise.all([
      llamar(url, 'POST', '/api/v1/citas', { cupoId }, maria),
      llamar(url, 'POST', '/api/v1/citas', { cupoId }, jose),
    ]);
    expect(respuestas.map((r) => r.estado).sort()).toEqual([201, 409]);
    const { rows } = await bd.query('SELECT count(*)::int AS total FROM citas WHERE cupo_id = $1', [cupoId]);
    expect(rows[0].total).toBe(1);
  });

  test('RN-11 en el repositorio: de 10 reservas simultáneas del mismo cupo solo 1 se guarda', async () => {
    const cupos = new CuposPostgresRepository(bd);
    const citas = new CitasPostgresRepository(bd);
    const token = await entrar(url, DATOS_JOSE);
    const cupoId = await cupoLibre(token, 'gin', 'hah');

    const intentos = await Promise.allSettled(
      Array.from({ length: 10 }, async () => {
        const cupo = (await cupos.buscarPorId(cupoId))!;
        const cita = Cita.reservar({
          pacienteId: randomUUID(), dni: new Dni('70000002'), cupo, ahora: new Date(),
          yaTieneCitaEseDiaEnLaEspecialidad: false, citasReservadasDelPaciente: 0,
        });
        await citas.guardarReserva(cita);
      }),
    );
    expect(intentos.filter((r) => r.status === 'fulfilled').length).toBe(1);
    for (const r of intentos.filter((r): r is PromiseRejectedResult => r.status === 'rejected')) {
      expect(r.reason.codigo).toBe('CUPO_NO_DISPONIBLE');
    }
  });

  test('RN-02 en la base: dos reservas simultáneas del mismo paciente, especialidad y día', async () => {
    const cupos = new CuposPostgresRepository(bd);
    const citas = new CitasPostgresRepository(bd);
    const token = await entrar(url, DATOS_JOSE);
    const primero = await cupoLibre(token, 'odo', 'csjb', 2);
    const cupoA = (await cupos.buscarPorId(primero))!;
    const libres = await cupos.disponibles('odo', 'csjb', cupoA.fechaHora, new Date(cupoA.fechaHora.getTime() + 6 * 3600_000));
    const cupoB = libres[0];

    const pacienteId = randomUUID();
    const reservar = (cupo: typeof cupoA) => citas.guardarReserva(Cita.reservar({
      pacienteId, dni: new Dni('70000002'), cupo, ahora: new Date(),
      yaTieneCitaEseDiaEnLaEspecialidad: false, citasReservadasDelPaciente: 0,
    }));
    const resultados = await Promise.allSettled([reservar(cupoA), reservar(cupoB)]);
    const rechazos = resultados.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(rechazos.length).toBe(1);
    expect(rechazos[0].reason.codigo).toBe('CITA_DUPLICADA');

    // El cupo del intento rechazado no quedó ocupado (la transacción se deshizo)
    const estados = await Promise.all([cupoA.id, cupoB.id].map(async (id) => (await cupos.buscarPorId(id))!.estaDisponible()));
    expect(estados.sort()).toEqual([false, true]);
  });

  test('spec 007: la agenda del día, la búsqueda por código y la hora de llegada se guardan en PostgreSQL', async () => {
    const cupos = new CuposPostgresRepository(bd);
    const citas = new CitasPostgresRepository(bd);
    expect(await new PersonalPostgresRepository(bd).establecimientoDe('70000099')).toBe('hra');
    expect(await new PersonalPostgresRepository(bd).establecimientoDe('70000001')).toBeNull();
    expect((await infra.catalogo.especialidadesDelEstablecimiento('csjb')).map((x) => x.id)).toEqual(['mg', 'odo']);

    const token = await entrar(url, DATOS_JOSE);
    const cupo = (await cupos.buscarPorId(await cupoLibre(token, 'car', 'hra')))!;
    const cita = Cita.reservar({
      pacienteId: randomUUID(), dni: new Dni('70000002'), cupo, ahora: new Date(),
      yaTieneCitaEseDiaEnLaEspecialidad: false, citasReservadasDelPaciente: 0,
    });
    await citas.guardarReserva(cita);

    const dia = diaEnLima(cupo.fechaHora);
    expect((await citas.delDia('hra', 'car', dia)).map((c) => c.codigo)).toContain(cita.codigo);
    expect(await citas.delDia('hah', 'car', dia)).toEqual([]);

    // Llegada registrada a la hora de la cita (RA-02 y RA-04 se cumplen ese instante)
    const leida = (await citas.buscarPorCodigo(cita.codigo))!;
    leida.registrarLlegada(cupo.fechaHora, 'hra');
    await citas.actualizar(leida);
    expect((await citas.buscarPorId(cita.id))!.llegadaEn?.getTime()).toBe(cupo.fechaHora.getTime());
  });

  test('citas de demostración (CITAS_DEMO): llenan la agenda del día sin duplicarse y avanzan con la hora', async () => {
    // Un día con cupos sembrados que no sea domingo, a las 10:30 en Lima
    let dia = diaEnLima(new Date(Date.now() + 2 * 86400000));
    if (new Date(`${dia}T12:00:00-05:00`).getUTCDay() === 0) dia = diaEnLima(new Date(Date.now() + 3 * 86400000));
    const manana = new Date(`${dia}T10:30:00-05:00`);
    const citas = new CitasPostgresRepository(bd);

    expect(await sembrarCitasDelDia(bd, manana, 'hash-de-prueba')).toBeGreaterThan(20);
    expect(await sembrarCitasDelDia(bd, manana, 'hash-de-prueba')).toBe(0);
    const ped = await citas.delDia('hra', 'ped', dia);
    expect(ped.length).toBeGreaterThanOrEqual(6);
    expect(ped.some((c) => c.estado === 'ATENDIDA')).toBe(true);
    expect(ped.some((c) => c.estado === 'RESERVADA' && c.llegadaEn === null)).toBe(true);

    // El mismo día a las 13:30, las citas de la mañana avanzan: hay más atendidas que a las 10:30
    await sembrarCitasDelDia(bd, new Date(`${dia}T13:30:00-05:00`), 'hash-de-prueba');
    const tarde = await citas.delDia('hra', 'ped', dia);
    // Spec 013: si ese día la médica demo tiene turno de mañana, su agenda también tiene pacientes.
    const deLaMedica = await citas.delMedico('med-rquispe', dia);
    const { rows: [turnoDemo] } = await bd.query(`SELECT tipo FROM turnos WHERE medico_id = 'med-rquispe' AND dia = $1`, [dia]);
    if (['M', 'T'].includes(turnoDemo?.tipo)) expect(deLaMedica.length).toBeGreaterThanOrEqual(6); // sus 6 + alguna cita demo general que cayó en sus cupos
    expect(tarde.filter((c) => c.estado === 'ATENDIDA').length).toBeGreaterThan(ped.filter((c) => c.estado === 'ATENDIDA').length);

    // Deja la base como estaba: libera los cupos y borra las citas de demostración
    await bd.query(`UPDATE cupos SET estado = 'DISPONIBLE' WHERE id IN (SELECT cupo_id FROM citas WHERE dia_lima = $1 AND dni_paciente LIKE '700001%')`, [dia]);
    await bd.query(`DELETE FROM atenciones WHERE cita_id IN (SELECT id FROM citas WHERE dia_lima = $1 AND dni_paciente LIKE '700001%')`, [dia]);
    await bd.query(`DELETE FROM citas WHERE dia_lima = $1 AND dni_paciente LIKE '700001%'`, [dia]);
  });

  test('spec 008: reprogramar en PostgreSQL cambia el cupo y el día, conserva el código y respeta RN-01 en carrera', async () => {
    const maria = await entrar(url, DATOS_MARIA);
    const jose = await entrar(url, DATOS_JOSE);
    const cupos = new CuposPostgresRepository(bd);
    const original = await cupoLibre(maria, 'ped', 'hah', 3);
    const cita = (await llamar(url, 'POST', '/api/v1/citas', { cupoId: original }, maria)).cuerpo;
    const deJose = (await llamar(url, 'POST', '/api/v1/citas', { cupoId: await cupoLibre(jose, 'ped', 'hah', 3) }, jose)).cuerpo;
    const destino = await cupoLibre(maria, 'ped', 'hah', 4);

    // María y José piden el mismo cupo nuevo a la vez: solo uno lo obtiene y el otro sigue con su cita
    const [rm, rj] = await Promise.all([
      llamar(url, 'PATCH', `/api/v1/citas/${cita.citaId}/reprogramar`, { cupoId: destino }, maria),
      llamar(url, 'PATCH', `/api/v1/citas/${deJose.citaId}/reprogramar`, { cupoId: destino }, jose),
    ]);
    expect([rm.estado, rj.estado].sort()).toEqual([200, 409]);
    const { rows: [conteo] } = await bd.query(`SELECT count(*)::int AS total FROM citas WHERE cupo_id = $1`, [destino]);
    expect(conteo.total).toBe(1);

    const ganadora = rm.estado === 200 ? { r: rm, cita, antes: original } : { r: rj, cita: deJose, antes: deJose.fechaHora };
    expect(ganadora.r.cuerpo.codigo).toBe(ganadora.cita.codigo);
    const { rows: [fila] } = await bd.query(`SELECT cupo_id, reprogramaciones, to_char(dia_lima, 'YYYY-MM-DD') AS dia FROM citas WHERE id = $1`, [ganadora.cita.citaId]);
    expect(fila).toEqual({ cupo_id: destino, reprogramaciones: 1, dia: ganadora.r.cuerpo.fechaHora.slice(0, 10) });
    if (rm.estado === 200) expect((await cupos.buscarPorId(original))!.estaDisponible()).toBe(true);
  });

  test('spec 010: el administrador crea un horario, lo desactiva y el cupo que se libera queda ANULADO', async () => {
    const admin = await entrar(url, { dni: '70000097', contrasena: 'Hampi2026' });
    const maria = await entrar(url, DATOS_MARIA);
    await bd.query(`UPDATE citas SET estado = 'CANCELADA' WHERE dni_paciente = '70000001'`); // RN-10: deja espacio para reservar
    const creada = await llamar(url, 'POST', '/api/v1/citas/admin/programaciones', {
      establecimientoId: 'csca', especialidadId: 'ped', medico: 'Dra. Integración', consultorio: 'Consultorio 9',
      dias: [1, 2, 3, 4, 5, 6, 7], horaInicio: '15:00', horaFin: '16:00', duracionMin: 30,
    }, admin);
    expect(creada.estado).toBe(201);
    expect(creada.cuerpo.cuposLibres).toBeGreaterThanOrEqual(60);
    const { rows: [oferta] } = await bd.query(`SELECT count(*)::int AS n FROM ofertas WHERE establecimiento_id = 'csca' AND especialidad_id = 'ped'`);
    expect(oferta.n).toBe(1);

    const cupoId = await cupoLibre(maria, 'ped', 'csca');
    expect(cupoId.startsWith(creada.cuerpo.id)).toBe(true);
    const cita = (await llamar(url, 'POST', '/api/v1/citas', { cupoId }, maria)).cuerpo;
    const apagada = await llamar(url, 'PATCH', `/api/v1/citas/admin/programaciones/${creada.cuerpo.id}`, { activa: false }, admin);
    expect(apagada.cuerpo).toMatchObject({ activa: false, cuposLibres: 0, citasReservadas: 1 });
    // RAD-09: si la paciente cancela, el cupo no vuelve a ofrecerse porque el horario ya no existe
    expect((await llamar(url, 'PATCH', `/api/v1/citas/${cita.citaId}/cancelar`, {}, maria)).estado).toBe(200);
    const { rows: [cupo] } = await bd.query('SELECT estado FROM cupos WHERE id = $1', [cupoId]);
    expect(cupo.estado).toBe('ANULADO');
    // La semilla periódica no revive los cupos anulados. Solo cuentan los futuros: si la prueba corre después
    // de las 16:00 de Lima, los cupos de hoy ya pasaron (nunca se ofrecen) y RAD-09 no los toca.
    await sembrarPostgres(bd, new Date(), async () => 'x');
    const { rows: [libres] } = await bd.query(
      `SELECT count(*)::int AS n FROM cupos WHERE programacion_id = $1 AND estado = 'DISPONIBLE' AND fecha_hora > now()`, [creada.cuerpo.id]);
    expect(libres.n).toBe(0);
  });

  test('specs 012 y 013: rol de turnos, ausencia con cita por reprogramar y atención del médico en PostgreSQL', async () => {
    const admin = await entrar(url, { dni: '70000097', contrasena: 'Hampi2026' });
    const maria = await entrar(url, DATOS_MARIA);
    await bd.query(`UPDATE citas SET estado = 'CANCELADA' WHERE dni_paciente = '70000001'`); // RN-10
    // Un médico nuevo con turno de tarde mañana y pasado (días dentro de la ventana de 30).
    const manana = diaEnLima(new Date(Date.now() + 86_400_000));
    const pasado = diaEnLima(new Date(Date.now() + 2 * 86_400_000));
    const medico = await llamar(url, 'POST', '/api/v1/citas/admin/medicos', {
      cmp: String(100000 + Math.floor(Math.random() * 800000)), nombres: 'Dra. Integración Turnos', establecimientoId: 'csca', especialidadId: 'mg', consultorio: `Consultorio ${randomUUID().slice(0, 6)}`,
    }, admin);
    expect(medico.estado).toBe(201);
    for (const dia of [manana, pasado]) {
      const t = await llamar(url, 'PUT', `/api/v1/citas/admin/medicos/${medico.cuerpo.id}/turnos/${dia}`, { tipo: 'T' }, admin);
      expect(t.cuerpo.cuposOfrecidos).toBe(18);
    }
    const cupoId = `md-${medico.cuerpo.id}-${manana.replaceAll('-', '')}-1300`;
    const cita = (await llamar(url, 'POST', '/api/v1/citas', { cupoId }, maria)).cuerpo;
    expect(cita.medico).toBe('Dra. Integración Turnos');

    // RT-08 y RT-12: la ausencia anula los cupos libres, suspende el ocupado y deja la cita por reprogramar.
    const aus = await llamar(url, 'POST', `/api/v1/citas/admin/medicos/${medico.cuerpo.id}/ausencias`, { tipo: 'LICENCIA', desde: manana, hasta: pasado }, admin);
    expect(aus.cuerpo).toMatchObject({ citasAfectadas: 1, cuposAnulados: 35 });
    const { rows: [cupo] } = await bd.query('SELECT estado, suspendido, canal FROM cupos WHERE id = $1', [cupoId]);
    expect(cupo).toEqual({ estado: 'OCUPADO', suspendido: true, canal: 'WEB' });
    expect((await llamar(url, 'GET', `/api/v1/citas/${cita.citaId}`, undefined, maria)).cuerpo.porReprogramar).toBe(true);
    // Si la paciente cancela, el cupo suspendido queda ANULADO (no vuelve a ofrecerse).
    await llamar(url, 'PATCH', `/api/v1/citas/${cita.citaId}/cancelar`, {}, maria);
    expect((await bd.query('SELECT estado FROM cupos WHERE id = $1', [cupoId])).rows[0].estado).toBe('ANULADO');
    // Anular la ausencia devuelve los cupos (también el de la cita cancelada).
    const anulada = await llamar(url, 'POST', `/api/v1/citas/admin/ausencias/${aus.cuerpo.ausencia.id}/anular`, {}, admin);
    expect(anulada.cuerpo.cuposOfrecidos).toBe(36);

    // Spec 013: la atención y el estado ATENDIDA se guardan juntos.
    const medicos = await bd.query(`SELECT id FROM medicos WHERE dni = '70000094'`);
    expect(medicos.rowCount).toBe(1);
    const repoCitas = new CitasPostgresRepository(bd);
    const otra = (await llamar(url, 'POST', '/api/v1/citas', { cupoId: `md-${medico.cuerpo.id}-${pasado.replaceAll('-', '')}-1320` }, maria)).cuerpo;
    expect((await repoCitas.delMedico(medico.cuerpo.id, pasado)).map((c) => c.id)).toEqual([otra.citaId]);
    const citaOtra = (await repoCitas.buscarPorId(otra.citaId))!;
    const repoAtenciones = new AtencionesPostgresRepository(bd);
    const atencion = Atencion.registrar({
      citaId: citaOtra.id, medicoId: medico.cuerpo.id, medico: 'Dra. Integración Turnos', pacienteId: citaOtra.pacienteId, especialidadId: 'mg',
      establecimientoId: 'csca', fechaHora: citaOtra.cupo.fechaHora, registradaEn: new Date(),
    }, { motivo: 'Control', diagnosticos: ['Z00.0'], indicaciones: 'Ninguna', signos: { pesoKg: 60, tallaCm: 155 } });
    await repoAtenciones.registrar(atencion, citaOtra);
    expect((await repoAtenciones.deCita(citaOtra.id))!.instantanea()).toMatchObject({ diagnosticos: [{ codigo: 'Z00.0' }], signos: { pesoKg: 60 } });
    expect((await repoAtenciones.delPaciente(citaOtra.pacienteId, 5)).map((x) => x.citaId)).toEqual([citaOtra.id]);
  });
});
