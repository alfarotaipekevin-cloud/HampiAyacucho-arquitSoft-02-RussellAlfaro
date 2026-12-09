import { devices, expect, test } from '@playwright/test';

/**
 * Spec 011 · E2E que faltaban: el flujo del ADMINISTRADOR (spec 010) de punta a punta
 * y la experiencia en celular (criterio 7 de la rúbrica: diseño responsivo).
 */

const API = process.env.API_URL ?? 'http://localhost:3000';
const CLAVE_DEMO = 'Hampi2026';
/** Mismo paciente y contraseña que reserva.spec.ts (en el CI comparten la base de datos). */
const JOSE = { dni: '70000002', fechaNacimiento: '1985-11-02', celular: '912345678', contrasena: 'Clave2026' };

async function ingresar(page: any, dni: string, contrasena = CLAVE_DEMO) {
  await page.goto('/ingresar');
  await page.getByLabel('Número de documento').fill(dni);
  await page.getByLabel('Contraseña', { exact: true }).fill(contrasena);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('heading', { name: '¿Qué quieres hacer hoy?' })).toBeVisible();
}

test.describe('Administrador', () => {
  test('crea una cuenta de personal de salud y esa persona entra a Admisión (spec 010)', async ({ page }) => {
    // DNI distinto en cada ejecución (79xxxxxx), para poder repetir la suite contra la misma base.
    const dni = `79${String(Date.now()).slice(-6)}`;
    const clave = 'Personal2026';

    await ingresar(page, '70000097');
    await page.getByRole('link', { name: 'Abrir administración' }).click();
    await page.getByRole('button', { name: 'Usuarios', exact: true }).click();
    await page.getByRole('button', { name: /Nueva cuenta/ }).click();

    const panel = page.getByRole('dialog', { name: 'Nueva cuenta' });
    await panel.getByLabel('DNI').fill(dni);
    await panel.getByLabel('Rol').selectOption('PERSONAL_SALUD');
    await panel.getByLabel('Nombres').fill('Rosa');
    await panel.getByLabel('Apellido paterno').fill('Ñaupari');
    await panel.getByLabel('Celular').fill('999888777');
    await panel.getByLabel('Establecimiento donde trabaja').selectOption({ index: 1 });
    await panel.getByLabel('Contraseña inicial').fill(clave);
    await panel.getByRole('button', { name: 'Crear cuenta' }).click();
    await expect(page.getByRole('status')).toContainText(`Ya puede ingresar con su DNI ${dni}`);

    // La cuenta aparece en el buscador.
    await page.getByLabel('Buscar').fill(dni);
    await expect(page.getByRole('button', { name: /Gestionar la cuenta de Rosa Ñaupari/ })).toBeVisible();

    // La nueva persona entra y ve su módulo de admisión.
    await page.context().clearCookies();
    await page.evaluate(() => localStorage.clear());
    await ingresar(page, dni, clave);
    await expect(page.getByRole('link', { name: 'Abrir admisión' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Abrir administración' })).toHaveCount(0);
  });
});

test.describe('Celular (iPhone 13)', () => {
  const { defaultBrowserType, ...iphone } = devices['iPhone 13'];
  test.use(iphone);

  const sinDesbordeHorizontal = async (page: any) => {
    const { ancho, contenido } = await page.evaluate(() => ({
      ancho: window.innerWidth,
      contenido: document.documentElement.scrollWidth,
    }));
    expect(contenido).toBeLessThanOrEqual(ancho + 1);
  };

  test('el ingreso, el portal y el calendario de reserva caben en la pantalla', async ({ page, request }) => {
    await request.post(`${API}/api/v1/identidad/registro`, { data: { ...JOSE, aceptaTratamientoDatos: true } });
    await page.goto('/ingresar');
    await sinDesbordeHorizontal(page);

    await ingresar(page, JOSE.dni, JOSE.contrasena);
    await sinDesbordeHorizontal(page);

    await page.goto('/citas/reservar');
    await page.getByRole('button', { name: 'Pediatría' }).click();
    await page.getByRole('button', { name: /Hospital Regional de Ayacucho/ }).click();
    await expect(page.getByRole('heading', { name: 'Elige el día' })).toBeVisible();
    await sinDesbordeHorizontal(page);
  });
});
