import { DATOS_JOSE, DATOS_MARIA, Entorno, entrar, levantarEntorno, llamar } from '../ayudantes';

/**
 * Spec 012 · Turnos de médicos. Reloj fijo: miércoles 4 de noviembre de 2026, 10:00 en Lima.
 * Rol base de la semilla en noviembre: la Dra. Rocío Quispe (Medicina general, H. Regional) hace
 * mañana (07:00–13:00) la semana del 1 al 7 y tarde (13:00–19:00) la del 8 al 14; el Dr. Pariona
 * (Pediatría) hace guardia nocturna el viernes 20.
 */
describe('Spec 012 · turnos de médicos', () => {
  let e: Entorno;
  let admin: string;
  let personal: string;
  let maria: string;
  let jose: string;

  const pedir = (metodo: string, ruta: string, token: string, cuerpo?: object) => llamar(e.url, metodo, `/api/v1${ruta}`, cuerpo, token);
  const cuposWeb = async (fecha: string, token = maria) =>
    (await pedir('GET', `/citas/cupos?especialidadId=mg&establecimientoId=hra&fecha=${fecha}`, token)).cuerpo as any[];
  const deRocio = (cupos: any[]) => cupos.filter((c) => c.id.startsWith('md-med-rquispe-'));
  const turno = (medicoId: string, dia: string, tipo: string) => pedir('PUT', `/citas/admin/medicos/${medicoId}/turnos/${dia}`, admin, { tipo });

  beforeAll(async () => {
    e = await levantarEntorno({ medicos: true });
    admin = await entrar(e.url, { dni: '70000097', contrasena: 'Hampi2026' });
    personal = await entrar(e.url, { dni: '70000099', contrasena: 'Hampi2026' });
    maria = await entrar(e.url, DATOS_MARIA);
    jose = await entrar(e.url, DATOS_JOSE);
  });
  afterAll(() => e.cerrar());

  test('CA-012-1: solo el administrador gestiona médicos y el rol; ve los médicos de un servicio', async () => {
    for (const token of [maria, personal]) {
      expect((await pedir('GET', '/citas/admin/medicos', token)).estado).toBe(403);
      expect((await pedir('PUT', '/citas/admin/medicos/med-rquispe/turnos/2026-11-06', token, { tipo: 'T' })).estado).toBe(403);
    }
    const r = await pedir('GET', '/citas/admin/medicos?establecimientoId=hra&especialidadId=mg', admin);
    expect(r.cuerpo.map((m: any) => m.nombres)).toEqual(['Dr. Alberto Cárdenas Ruiz', 'Dra. Rocío Quispe Huamán']);
    expect(r.cuerpo[1]).toMatchObject({ cmp: '045821', dni: '70000094', consultorio: 'Consultorio 11', especialidad: 'Medicina general' });
    const def = (await pedir('GET', '/citas/admin/turnos/definiciones', admin)).cuerpo;
    expect(def.turnos.map((t: any) => t.tipo)).toEqual(['M', 'T', 'GD', 'GN', 'L']);
    expect(def.topeHorasMes).toBe(150);
  });

  test('CA-012-2: el rol del mes muestra un renglón por médico con sus turnos y horas', async () => {
    const r = await pedir('GET', '/citas/admin/rol?establecimientoId=hra&especialidadId=mg&mes=2026-11', admin);
    expect(r.estado).toBe(200);
    expect(r.cuerpo.dias).toHaveLength(30);
    expect(r.cuerpo.dias[3]).toMatchObject({ dia: '2026-11-04', diaSemana: 'Mié', pasado: false });
    const rocio = r.cuerpo.medicos.find((m: any) => m.medico.id === 'med-rquispe');
    expect(rocio.turnos['2026-11-05']).toBe('M');
    expect(rocio.turnos['2026-11-09']).toBe('T');
    expect(rocio.turnos['2026-11-08']).toBe('L');
    expect(rocio.horas).toBeLessThanOrEqual(150);
  });

  test('CA-012-3: la web solo ofrece los cupos WEB del turno; los de ventanilla no se reservan por internet (RT-10)', async () => {
    const cupos = deRocio(await cuposWeb('2026-11-05'));
    expect(cupos).toHaveLength(12);
    expect(cupos[0]).toMatchObject({ id: 'md-med-rquispe-20261105-0700', medico: 'Dra. Rocío Quispe Huamán', consultorio: 'Consultorio 11' });
    expect(cupos.map((c) => c.id)).not.toContain('md-med-rquispe-20261105-0740');
    const r = await pedir('POST', '/citas', maria, { cupoId: 'md-med-rquispe-20261105-0740' });
    expect(r.estado).toBe(409);
    expect(r.cuerpo.error.codigo).toBe('CUPO_DE_VENTANILLA');
  });

  test('CA-012-4: cambiar el turno de un día rehace sus cupos', async () => {
    const r = await turno('med-rquispe', '2026-11-06', 'T');
    expect(r.estado).toBe(200);
    expect(r.cuerpo).toMatchObject({ tipo: 'T', cuposOfrecidos: 18, cuposAnulados: 18, citasAfectadas: 0 });
    const horas = deRocio(await cuposWeb('2026-11-06')).map((c) => c.fechaHora.slice(11, 16));
    expect(horas[0]).toBe('13:00');
    expect(horas).not.toContain('07:00');
  });

  test('CA-012-5: reglas del rol: día pasado, descanso post guardia, consultorio ocupado y tope de horas', async () => {
    expect((await turno('med-rquispe', '2026-11-03', 'M')).cuerpo.error.codigo).toBe('DIA_PASADO');
    expect((await turno('med-rquispe', '2026-11-06', 'X')).estado).toBe(400);
    const post = await turno('med-hpariona', '2026-11-21', 'M');
    expect(post.estado).toBe(409);
    expect(post.cuerpo.error.codigo).toBe('DESCANSO_POST_GUARDIA');

    const nuevo = await pedir('POST', '/citas/admin/medicos', admin, {
      cmp: '061001', nombres: 'Dr. Nuevo Prueba', establecimientoId: 'hra', especialidadId: 'mg', consultorio: 'consultorio 11',
    });
    expect(nuevo.estado).toBe(201);
    const id = nuevo.cuerpo.id;
    const ocupado = await turno(id, '2026-11-05', 'M');
    expect(ocupado.cuerpo.error).toMatchObject({ codigo: 'CONSULTORIO_OCUPADO' });
    expect(ocupado.cuerpo.error.mensaje).toContain('Rocío');
    expect((await turno(id, '2026-11-05', 'GD')).estado).toBe(200); // la guardia es en emergencia

    // Consultorio 1 lo usa el horario fijo del Dr. Gutiérrez (spec 010) de 08:00 a 13:00.
    await pedir('PATCH', `/citas/admin/medicos/${id}`, admin, { consultorio: 'Consultorio 1' });
    const fijo = await turno(id, '2026-11-06', 'M');
    expect(fijo.cuerpo.error.codigo).toBe('CONSULTORIO_OCUPADO');
    expect(fijo.cuerpo.error.mensaje).toContain('horario fijo');

    for (let d = 6; d <= 16; d++) expect((await turno(id, `2026-11-${String(d).padStart(2, '0')}`, 'GD')).estado).toBe(200);
    const tope = await turno(id, '2026-11-17', 'GD'); // 13 guardias = 156 horas
    expect(tope.cuerpo.error.codigo).toBe('TOPE_HORAS');

    expect((await pedir('POST', '/citas/admin/medicos', admin, {
      cmp: '061001', nombres: 'Otro', establecimientoId: 'hra', especialidadId: 'mg', consultorio: 'C 30',
    })).cuerpo.error.codigo).toBe('CMP_EXISTENTE');
    expect((await pedir('POST', '/citas/admin/medicos', admin, {
      cmp: '061002', nombres: 'Otro', establecimientoId: 'csca', especialidadId: 'car', consultorio: 'C 30',
    })).cuerpo.error.codigo).toBe('SERVICIO_NO_EXISTE');
  });

  test('CA-012-6: una ausencia anula los cupos, deja la cita por reprogramar con SMS; anularla la restablece (RT-08, RT-12)', async () => {
    const cita = (await pedir('POST', '/citas', maria, { cupoId: 'md-med-rquispe-20261109-1300' })).cuerpo;
    expect(cita.medico).toBe('Dra. Rocío Quispe Huamán');

    const aus = await pedir('POST', '/citas/admin/medicos/med-rquispe/ausencias', admin, { tipo: 'VACACIONES', desde: '2026-11-09', hasta: '2026-11-13', motivo: 'Vacaciones programadas' });
    expect(aus.estado).toBe(201);
    expect(aus.cuerpo).toMatchObject({ citasAfectadas: 1, avisosEnviados: 1 });
    expect(e.sms.porReprogramar.at(-1)).toMatchObject({ codigo: cita.codigo, celular: '987654321' });
    expect(deRocio(await cuposWeb('2026-11-10'))).toEqual([]);
    expect((await pedir('GET', `/citas/${cita.citaId}`, maria)).cuerpo.porReprogramar).toBe(true);
    expect((await pedir('GET', '/citas/mias', maria)).cuerpo.find((c: any) => c.citaId === cita.citaId).porReprogramar).toBe(true);

    expect((await turno('med-rquispe', '2026-11-10', 'M')).cuerpo.error.codigo).toBe('MEDICO_AUSENTE');
    const rol = (await pedir('GET', '/citas/admin/rol?establecimientoId=hra&especialidadId=mg&mes=2026-11', admin)).cuerpo;
    expect(rol.medicos.find((m: any) => m.medico.id === 'med-rquispe').ausente['2026-11-10']).toBe('VACACIONES');
    expect((await pedir('POST', '/citas/admin/medicos/med-rquispe/ausencias', admin, { tipo: 'LICENCIA', desde: '2026-11-12', hasta: '2026-11-16' })).cuerpo.error.codigo)
      .toBe('AUSENCIA_SUPERPUESTA');

    const anulada = await pedir('POST', `/citas/admin/ausencias/${aus.cuerpo.ausencia.id}/anular`, admin);
    expect(anulada.cuerpo).toMatchObject({ citasRestablecidas: 1 });
    expect(deRocio(await cuposWeb('2026-11-10')).length).toBe(12);
    expect((await pedir('GET', `/citas/${cita.citaId}`, maria)).cuerpo.porReprogramar).toBe(false);
  });

  test('CA-012-7: un bloqueo quita unas horas; la cita afectada se reprograma sin gastar su límite', async () => {
    const citaId = (await pedir('GET', '/citas/mias', maria)).cuerpo.find((c: any) => c.fechaHora.startsWith('2026-11-09')).citaId;
    const b = await pedir('POST', '/citas/admin/medicos/med-rquispe/bloqueos', admin, { dia: '2026-11-09', horaInicio: '13:00', horaFin: '14:00', motivo: 'Junta médica' });
    expect(b.estado).toBe(201);
    expect(b.cuerpo.citasAfectadas).toBe(1);
    const horas = deRocio(await cuposWeb('2026-11-09')).map((c) => c.fechaHora.slice(11, 16));
    expect(horas).not.toContain('13:20');
    expect(horas[0]).toBe('14:00');
    expect((await pedir('POST', '/citas/admin/medicos/med-rquispe/bloqueos', admin, { dia: '2026-11-08', horaInicio: '13:00', horaFin: '14:00', motivo: 'X' })).cuerpo.error.codigo)
      .toBe('SIN_TURNO_DE_CONSULTA');

    const r = await pedir('PATCH', `/citas/${citaId}/reprogramar`, maria, { cupoId: 'md-med-rquispe-20261109-1400' });
    expect(r.estado).toBe(200);
    expect(r.cuerpo).toMatchObject({ porReprogramar: false, fechaHora: '2026-11-09T14:00:00-05:00' });
    // El cupo de las 13:00 no vuelve a ofrecerse mientras siga el bloqueo; al anularlo, sí.
    expect(deRocio(await cuposWeb('2026-11-09')).map((c) => c.fechaHora.slice(11, 16))).not.toContain('13:00');
    await pedir('POST', `/citas/admin/bloqueos/${b.cuerpo.bloqueo.id}/anular`, admin);
    expect(deRocio(await cuposWeb('2026-11-09')).map((c) => c.fechaHora.slice(11, 16))).toContain('13:00');
  });

  test('CA-012-8: copiar el mes anterior llena los días vacíos con el turno de 4 semanas antes (RT-14)', async () => {
    const nuevo = (await pedir('POST', '/citas/admin/medicos', admin, {
      cmp: '061003', nombres: 'Dra. Copia Prueba', establecimientoId: 'hah', especialidadId: 'ped', consultorio: 'Consultorio 30',
    })).cuerpo;
    await turno(nuevo.id, '2026-11-05', 'M');
    await turno(nuevo.id, '2026-11-06', 'T');
    const r = await pedir('POST', '/citas/admin/rol/copiar', admin, { establecimientoId: 'hah', especialidadId: 'ped', mes: '2026-12' });
    expect(r.estado).toBe(200);
    expect(r.cuerpo.copiados).toBe(2);
    const rol = (await pedir('GET', '/citas/admin/rol?establecimientoId=hah&especialidadId=ped&mes=2026-12', admin)).cuerpo;
    expect(rol.medicos[0].turnos).toMatchObject({ '2026-12-03': 'M', '2026-12-04': 'T' });
  });

  test('CA-012-9: admisión da un cupo de ventanilla a un paciente con cuenta (RT-15)', async () => {
    const libres = await pedir('GET', '/citas/admision/presencial?especialidadId=mg&fecha=2026-11-05', personal);
    expect(libres.estado).toBe(200);
    expect(libres.cuerpo.porCanal.ADMISION).toBeGreaterThanOrEqual(5);
    const ventanilla = libres.cuerpo.cupos.find((c: any) => c.canal === 'ADMISION');
    const r = await pedir('POST', '/citas/admision/presencial', personal, { dni: '70000002', cupoId: ventanilla.id });
    expect(r.estado).toBe(201);
    expect(r.cuerpo).toMatchObject({ paciente: 'José Luis Huamán Cárdenas', estado: 'RESERVADA' });
    expect((await pedir('GET', '/citas/mias', jose)).cuerpo).toHaveLength(1);

    const sinCuenta = await pedir('POST', '/citas/admision/presencial', personal, { dni: '70000003', cupoId: libres.cuerpo.cupos[1].id });
    expect(sinCuenta.cuerpo.error.codigo).toBe('PACIENTE_SIN_CUENTA');
    const otroEst = await pedir('POST', '/citas/admision/presencial', personal, { dni: '70000002', cupoId: 'md-med-mccahuana-20261105-1300' });
    expect(otroEst.estado).toBe(404);
    expect((await pedir('GET', '/citas/admision/presencial?especialidadId=mg', maria)).estado).toBe(403);
  });

  test('CA-012-10: desactivar a un médico anula sus cupos libres', async () => {
    const r = await pedir('PATCH', '/citas/admin/medicos/med-acardenas', admin, { activo: false });
    expect(r.estado).toBe(200);
    expect(r.cuerpo.cuposAnulados).toBeGreaterThan(0);
    const cupos = await cuposWeb('2026-11-05');
    expect(cupos.some((c) => c.id.startsWith('md-med-acardenas-'))).toBe(false);
  });
});
