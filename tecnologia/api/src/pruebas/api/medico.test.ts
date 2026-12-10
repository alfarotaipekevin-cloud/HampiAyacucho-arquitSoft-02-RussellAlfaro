import { DATOS_JOSE, DATOS_MARIA, Entorno, entrar, levantarEntorno, llamar } from '../ayudantes';

/**
 * Spec 013 · Rol MÉDICO. Reloj fijo: miércoles 4 de noviembre de 2026, 10:00 en Lima.
 * Médica demo: 70000094, vinculada a la Dra. Rocío Quispe (turno mañana 07:00–13:00 esa semana).
 */
describe('Spec 013 · rol médico: agenda y registro de la atención', () => {
  let e: Entorno;
  let admin: string;
  let personal: string;
  let medica: string;
  let maria: string;
  let jose: string;
  let citaMaria: string;
  let citaJose: string;

  const pedir = (metodo: string, ruta: string, token: string, cuerpo?: object) => llamar(e.url, metodo, `/api/v1${ruta}`, cuerpo, token);
  const atencion = {
    motivo: 'Dolor de garganta y fiebre desde ayer', diagnosticos: ['J02.9'], indicaciones: 'Paracetamol 500 mg cada 8 horas por 3 días. Abundantes líquidos.',
    signos: { presionSistolica: 110, presionDiastolica: 70, temperatura: 38.2, frecuenciaCardiaca: 88, saturacion: 97, pesoKg: 62, tallaCm: 158 },
    proximoControlDias: 7,
  };

  beforeAll(async () => {
    e = await levantarEntorno({ medicos: true });
    admin = await entrar(e.url, { dni: '70000097', contrasena: 'Hampi2026' });
    personal = await entrar(e.url, { dni: '70000099', contrasena: 'Hampi2026' });
    medica = await entrar(e.url, { dni: '70000094', contrasena: 'Hampi2026' });
    maria = await entrar(e.url, DATOS_MARIA);
    jose = await entrar(e.url, DATOS_JOSE);
    citaMaria = (await pedir('POST', '/citas', maria, { cupoId: 'md-med-rquispe-20261104-1020' })).cuerpo.citaId;
    citaJose = (await pedir('POST', '/citas', jose, { cupoId: 'md-med-rquispe-20261104-1040' })).cuerpo.citaId;
  });
  afterAll(() => e.cerrar());

  test('CA-013-1: el médico ve la tarjeta "Mi agenda" y solo él entra a sus rutas', async () => {
    const modulos = (await pedir('GET', '/portal/modulos', medica)).cuerpo.modulos;
    expect(modulos[0]).toMatchObject({ clave: 'agenda-medico', ruta: '/medico', estado: 'ACTIVO' });
    for (const token of [maria, personal, admin]) expect((await pedir('GET', '/citas/medico/agenda', token)).estado).toBe(403);
  });

  test('CA-013-2: la agenda de hoy muestra el turno, el resumen y los pacientes por hora', async () => {
    const r = await pedir('GET', '/citas/medico/agenda', medica);
    expect(r.estado).toBe(200);
    expect(r.cuerpo).toMatchObject({
      fecha: '2026-11-04', hoy: true,
      medico: { nombres: 'Dra. Rocío Quispe Huamán', cmp: '045821', establecimiento: 'H. Regional Ayacucho', especialidad: 'Medicina general' },
      turno: { tipo: 'M', inicio: '07:00', fin: '13:00' },
      resumen: { citas: 2, porLlegar: 2 },
    });
    expect(r.cuerpo.citas.map((c: any) => c.paciente)).toEqual(['María Elena Quispe Huamán', 'José Luis Huamán Cárdenas']);
    expect(r.cuerpo.citas[0]).toMatchObject({ dni: '70000001', canal: 'WEB', estadoAgenda: 'POR_LLEGAR' });
    expect((await pedir('GET', '/citas/medico/agenda?fecha=2026-12-30', medica)).cuerpo.error.codigo).toBe('FECHA_FUERA_DE_RANGO');
    const rol = (await pedir('GET', '/citas/medico/rol?mes=2026-11', medica)).cuerpo;
    expect(rol.dias.find((d: any) => d.dia === '2026-11-04').turno).toBe('M');
    expect(rol.horas).toBeGreaterThan(100);
  });

  test('CA-013-3: no se registra la atención si el paciente no llegó (RA-05)', async () => {
    const r = await pedir('PUT', `/citas/medico/citas/${citaMaria}/atencion`, medica, atencion);
    expect(r.estado).toBe(409);
    expect(r.cuerpo.error.codigo).toBe('SIN_LLEGADA');
  });

  test('CA-013-4: con la llegada registrada, el médico registra la atención y la cita queda ATENDIDA', async () => {
    expect((await pedir('POST', `/citas/admision/${citaMaria}/llegada`, personal)).estado).toBe(200);
    const ficha = await pedir('GET', `/citas/medico/citas/${citaMaria}/atencion`, medica);
    expect(ficha.cuerpo).toMatchObject({ atencion: null, historial: [], cita: { estadoAgenda: 'EN_ESPERA' } });
    expect(ficha.cuerpo.cie10.length).toBeGreaterThan(20);

    expect((await pedir('PUT', `/citas/medico/citas/${citaMaria}/atencion`, medica, { ...atencion, diagnosticos: ['X99'] })).estado).toBe(400);
    expect((await pedir('PUT', `/citas/medico/citas/${citaMaria}/atencion`, medica, { ...atencion, signos: { temperatura: 48 } })).estado).toBe(400);

    const r = await pedir('PUT', `/citas/medico/citas/${citaMaria}/atencion`, medica, atencion);
    expect(r.estado).toBe(200);
    expect(r.cuerpo.cita.estadoAgenda).toBe('ATENDIDA');
    expect(r.cuerpo.atencion).toMatchObject({ imc: 24.8, diagnosticos: [{ codigo: 'J02.9', descripcion: 'Faringitis aguda' }], proximoControlDias: 7 });
    expect((await pedir('GET', '/citas/medico/agenda', medica)).cuerpo.resumen).toMatchObject({ atendidas: 1, porLlegar: 1 });
  });

  test('CA-013-5: el paciente ve el diagnóstico y las indicaciones en su ficha (RM-10)', async () => {
    const ficha = (await pedir('GET', `/citas/${citaMaria}`, maria)).cuerpo;
    expect(ficha.estado).toBe('ATENDIDA');
    expect(ficha.atencion).toMatchObject({ indicaciones: atencion.indicaciones, medico: 'Dra. Rocío Quispe Huamán', diagnosticos: [{ codigo: 'J02.9' }] });
    expect((await pedir('GET', `/citas/${citaJose}`, jose)).cuerpo.atencion).toBeUndefined();
  });

  test('CA-013-6: la atención se corrige el mismo día, pero no al día siguiente (RM-08)', async () => {
    const r = await pedir('PUT', `/citas/medico/citas/${citaMaria}/atencion`, medica, { ...atencion, diagnosticos: ['J02.9', 'R50.9'] });
    expect(r.estado).toBe(200);
    expect(r.cuerpo.atencion.diagnosticos).toHaveLength(2);
  });

  test('CA-013-7: "no se presentó" solo después de la tolerancia (RM-04)', async () => {
    const pronto = await pedir('POST', `/citas/medico/citas/${citaJose}/no-asistio`, medica);
    expect(pronto.cuerpo.error.codigo).toBe('AUN_EN_TOLERANCIA');
    e.reloj.avanzarMinutos(65); // 11:05
    const r = await pedir('POST', `/citas/medico/citas/${citaJose}/no-asistio`, medica);
    expect(r.estado).toBe(200);
    expect(r.cuerpo).toMatchObject({ estado: 'NO_ASISTIO', estadoAgenda: 'NO_ASISTIO' });
  });

  test('CA-013-8: una cita de otro médico responde 404 (RM-02)', async () => {
    const otra = (await pedir('POST', '/citas', jose, { cupoId: 'hra-mg-20261105-0800' })).cuerpo.citaId;
    expect((await pedir('GET', `/citas/medico/citas/${otra}/atencion`, medica)).estado).toBe(404);
  });

  test('CA-013-9: el historial muestra las atenciones previas del paciente', async () => {
    const segunda = (await pedir('POST', '/citas', maria, { cupoId: 'md-med-rquispe-20261105-0700' })).cuerpo.citaId;
    e.reloj.actual = new Date('2026-11-05T06:50:00-05:00');
    expect((await pedir('PUT', `/citas/medico/citas/${citaMaria}/atencion`, medica, atencion)).cuerpo.error.codigo).toBe('ATENCION_CERRADA');
    await pedir('POST', `/citas/admision/${segunda}/llegada`, personal);
    const ficha = (await pedir('GET', `/citas/medico/citas/${segunda}/atencion`, medica)).cuerpo;
    expect(ficha.historial).toHaveLength(1);
    expect(ficha.historial[0]).toMatchObject({ citaId: citaMaria, especialidad: 'Medicina general', motivo: atencion.motivo });
  });

  test('CA-013-10: una cuenta MEDICO sin vincular recibe 403; el administrador la vincula por DNI (RM-01)', async () => {
    await pedir('POST', '/identidad/admin/usuarios', admin, {
      dni: '70000081', nombres: 'Alberto', apellidoPaterno: 'Cárdenas', celular: '999888777', rol: 'MEDICO', contrasena: 'Clave2026',
    });
    const token = await entrar(e.url, { dni: '70000081', contrasena: 'Clave2026' });
    const sin = await pedir('GET', '/citas/medico/agenda', token);
    expect(sin.estado).toBe(403);
    expect(sin.cuerpo.error.codigo).toBe('SIN_MEDICO');
    expect((await pedir('PATCH', '/citas/admin/medicos/med-acardenas', admin, { dni: '70000094' })).cuerpo.error.codigo).toBe('DNI_MEDICO_EXISTENTE');
    expect((await pedir('PATCH', '/citas/admin/medicos/med-acardenas', admin, { dni: '70000081' })).estado).toBe(200);
    expect((await pedir('GET', '/citas/medico/agenda', token)).cuerpo.medico.nombres).toBe('Dr. Alberto Cárdenas Ruiz');
  });
});
