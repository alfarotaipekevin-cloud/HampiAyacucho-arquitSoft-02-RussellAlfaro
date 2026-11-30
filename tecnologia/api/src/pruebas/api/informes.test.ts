import { DATOS_JOSE, DATOS_MARIA, Entorno, entrar, levantarEntorno, llamar } from '../ayudantes';

/**
 * Spec 009 · Informes del personal de salud. Reloj fijo: miércoles 4 de noviembre de 2026, 10:00 en Lima.
 * Personal 70000099 trabaja en el Hospital Regional (hra); 70000096 en el Hospital de Huanta (hah).
 */
describe('Spec 009 · informes de citas del personal de salud', () => {
  let e: Entorno;
  let personal: string;
  let personalHuanta: string;
  let maria: string;
  let jose: string;

  const api = (metodo: string, ruta: string, token: string, cuerpo?: object) =>
    llamar(e.url, metodo, `/api/v1/citas${ruta}`, cuerpo ?? (metodo === 'GET' ? undefined : {}), token);
  const reservar = async (token: string, cupoId: string) => (await api('POST', '', token, { cupoId })).cuerpo;
  const informe = (consulta: string, token = personal) => api('GET', `/admision/informe?${consulta}`, token);

  beforeAll(async () => {
    e = await levantarEntorno();
    personal = await entrar(e.url, { dni: '70000099', contrasena: 'Hampi2026' });
    personalHuanta = await entrar(e.url, { dni: '70000096', contrasena: 'Hampi2026' });
    maria = await entrar(e.url, DATOS_MARIA);
    jose = await entrar(e.url, DATOS_JOSE);

    // Hoy: María llega y se atiende; José no llega (pasa la tolerancia)
    const atendida = await reservar(maria, 'hra-ped-20261104-1040');
    await reservar(jose, 'hra-ped-20261104-1020');
    expect((await api('POST', `/admision/${atendida.citaId}/llegada`, personal)).estado).toBe(200);
    expect((await api('POST', `/admision/${atendida.citaId}/atencion`, personal)).estado).toBe(200);
    // Mañana: María cancela
    const cancelada = await reservar(maria, 'hra-ped-20261105-0800');
    expect((await api('PATCH', `/${cancelada.citaId}/cancelar`, maria)).estado).toBe(200);
    // Viernes: José reserva y reprograma a otra hora del mismo día
    const viernes = await reservar(jose, 'hra-ped-20261106-0900');
    expect((await api('PATCH', `/${viernes.citaId}/reprogramar`, jose, { cupoId: 'hra-ped-20261106-1000' })).estado).toBe(200);
    // Otro servicio, que no debe mezclarse
    await reservar(maria, 'hra-mg-20261106-1000');

    e.reloj.avanzarMinutos(41); // 10:41: la cita de las 10:20 ya pasó su tolerancia
  });
  afterAll(() => e.cerrar());

  test('CA-009-1 (RI-04, RI-05): cuenta las citas del servicio por estado, con asistencia y hora pico', async () => {
    const r = await informe('especialidadId=ped&desde=2026-11-04&hasta=2026-11-06');
    expect(r.estado).toBe(200);
    expect(r.cuerpo).toMatchObject({
      establecimiento: { id: 'hra' },
      servicio: { id: 'ped', nombre: 'Pediatría' },
      desde: '2026-11-04',
      hasta: '2026-11-06',
      generadoEn: '2026-11-04T10:41:00-05:00',
      totales: { citas: 3, atendidas: 1, noLlegaron: 1, enEspera: 0, porLlegar: 1, canceladas: 1, reprogramadas: 1 },
      asistencia: 50,
      horaPico: { hora: '10:00', citas: 3 },
      porHora: [{ hora: '10:00', citas: 3 }],
    });
    expect(r.cuerpo.porDia).toEqual([
      { fecha: '2026-11-04', citas: 2, atendidas: 1, noLlegaron: 1, enEspera: 0, porLlegar: 0, canceladas: 0 },
      { fecha: '2026-11-05', citas: 0, atendidas: 0, noLlegaron: 0, enEspera: 0, porLlegar: 0, canceladas: 1 },
      { fecha: '2026-11-06', citas: 1, atendidas: 0, noLlegaron: 0, enEspera: 0, porLlegar: 1, canceladas: 0 },
    ]);
  });

  test('CA-009-2 (RI-02): sin fechas usa los últimos 7 días hasta hoy y omite el domingo sin citas', async () => {
    const r = await informe('especialidadId=ped');
    expect(r.estado).toBe(200);
    expect([r.cuerpo.desde, r.cuerpo.hasta]).toEqual(['2026-10-29', '2026-11-04']);
    expect(r.cuerpo.porDia.map((d: any) => d.fecha)).toEqual(['2026-10-29', '2026-10-30', '2026-10-31', '2026-11-02', '2026-11-03', '2026-11-04']);
    expect(r.cuerpo.totales.citas).toBe(2);
  });

  test('CA-009-3 (RI-02): rechaza rangos inválidos, de más de 31 días o fuera de los límites', async () => {
    const casos: [string, string][] = [
      ['desde=2026-11-06&hasta=2026-11-04', 'RANGO_INVALIDO'],
      ['desde=2026-10-01&hasta=2026-11-01', 'RANGO_DEMASIADO_LARGO'],
      ['desde=2026-11-04&hasta=2026-11-12', 'FECHA_FUERA_DE_RANGO'],
      ['desde=2025-10-01&hasta=2025-10-05', 'FECHA_FUERA_DE_RANGO'],
      ['desde=04/11/2026', 'DATOS_INVALIDOS'],
    ];
    for (const [consulta, codigo] of casos) {
      const r = await informe(`especialidadId=ped&${consulta}`);
      expect(`${consulta} → ${r.estado} ${r.cuerpo.error?.codigo}`).toBe(`${consulta} → 400 ${codigo}`);
    }
    // 31 días exactos sí se aceptan
    expect((await informe('especialidadId=ped&desde=2026-10-05&hasta=2026-11-04')).estado).toBe(200);
  });

  test('CA-009-4 (RI-01): solo su establecimiento y un servicio que atienda', async () => {
    expect((await informe('')).cuerpo.error.codigo).toBe('ESPECIALIDAD_REQUERIDA');
    expect((await informe('especialidadId=odo')).estado).toBe(404);
    const huanta = await informe('especialidadId=ped&desde=2026-11-04&hasta=2026-11-06', personalHuanta);
    expect(huanta.cuerpo.establecimiento.id).toBe('hah');
    expect(huanta.cuerpo.totales).toMatchObject({ citas: 0, canceladas: 0 });
    expect(huanta.cuerpo.asistencia).toBeNull();
    expect(huanta.cuerpo.horaPico).toBeNull();
    expect((await informe('especialidadId=ped', maria)).estado).toBe(403);
  });

  test('CA-009-5 (RI-03): el informe no lleva nombres, DNI ni códigos de pacientes', async () => {
    const texto = JSON.stringify((await informe('especialidadId=ped&desde=2026-11-04&hasta=2026-11-06')).cuerpo);
    for (const dato of ['70000001', '70000002', 'María', 'José', 'HAMPI-']) expect(texto).not.toContain(dato);
  });

  test('CA-009-6 (RI-06): descarga el mismo informe en CSV para Excel', async () => {
    const r = await fetch(`${e.url}/api/v1/citas/admision/informe.csv?especialidadId=ped&desde=2026-11-04&hasta=2026-11-06`, {
      headers: { Authorization: `Bearer ${personal}` },
    });
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toMatch(/text\/csv/);
    expect(r.headers.get('content-disposition')).toContain('informe-ped-2026-11-04-al-2026-11-06.csv');
    const bytes = new Uint8Array(await r.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // BOM UTF-8
    const texto = new TextDecoder().decode(bytes);
    expect(texto).toContain('Hospital Regional');
    expect(texto).toContain('3;1;1;0;1;1;1;50;10:00');
    expect(texto).toContain('2026-11-05;0;0;0;0;0;1');
    expect(texto).not.toContain('70000001');
    expect((await fetch(`${e.url}/api/v1/citas/admision/informe.csv?especialidadId=ped`)).status).toBe(401);
  });
});
