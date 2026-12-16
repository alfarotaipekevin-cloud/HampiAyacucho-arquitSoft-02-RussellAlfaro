import { DATOS_MARIA, Entorno, entrar, levantarEntorno } from '../ayudantes';

/** Spec 011 · Nube escalable: versión en /salud (prueba de humo del CD) y caché HTTP por capas. */
describe('Spec 011 · caché HTTP y versión desplegada', () => {
  let e: Entorno;
  let maria: string;

  const pedir = (ruta: string, token?: string) =>
    fetch(`${e.url}${ruta}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });

  beforeAll(async () => {
    e = await levantarEntorno();
    maria = await entrar(e.url, DATOS_MARIA);
  });
  afterAll(() => e.cerrar());

  test('CA-011-1: /salud informa la versión desplegada y nunca se guarda en caché', async () => {
    const r = await pedir('/salud');
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(await r.json()).toMatchObject({ estado: 'ok', version: expect.any(String) });
  });

  test('CA-011-2: el catálogo se guarda 5 minutos solo en el navegador (privado)', async () => {
    for (const ruta of ['/api/v1/citas/especialidades', '/api/v1/citas/establecimientos?especialidadId=ped']) {
      const r = await pedir(ruta, maria);
      expect(r.status).toBe(200);
      expect(r.headers.get('cache-control')).toBe('private, max-age=300');
    }
  });

  test('CA-011-3: los datos de pacientes y los errores no se guardan en ninguna caché (ni en la CDN)', async () => {
    for (const [ruta, token] of [['/api/v1/citas/mias', maria], ['/api/v1/identidad/yo', maria], ['/api/v1/citas/mias', undefined]] as const) {
      const r = await pedir(ruta, token);
      expect(r.headers.get('cache-control')).toBe('no-store');
    }
  });
});
