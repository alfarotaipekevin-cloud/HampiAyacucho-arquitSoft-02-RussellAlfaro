import { expect, test } from '@playwright/test';

/**
 * Specs 012 y 013 · Turnos de médicos y rol MÉDICO, de punta a punta:
 * el administrador ve el rol mensual pintado por colores y la médica demo ve su agenda y su rol del mes.
 * No depende de la hora: las aserciones valen tanto si hoy tiene pacientes como si no.
 */
const MEDICA = { dni: '70000094', contrasena: 'Hampi2026' };
const ADMIN = { dni: '70000097', contrasena: 'Hampi2026' };

async function ingresar(page: any, dni: string, contrasena: string) {
  await page.goto('/ingresar');
  await page.getByLabel('Número de documento').fill(dni);
  await page.getByLabel('Contraseña', { exact: true }).fill(contrasena);
  await page.getByRole('button', { name: /ingresar/i }).first().click();
  await expect(page).toHaveURL(/portal/);
}

test('el administrador ve el rol de turnos del mes con la médica demo (spec 012)', async ({ page }) => {
  await ingresar(page, ADMIN.dni, ADMIN.contrasena);
  await page.goto('/administracion');
  await page.getByRole('button', { name: /Rol de turnos/ }).click();
  await expect(page.locator('.rol-tabla')).toBeVisible();
  await expect(page.getByRole('button', { name: /Ver Dra\. Rocío Quispe Huamán/ })).toBeVisible();
  await expect(page.getByRole('radio', { name: /Guardia nocturna/ })).toBeVisible();
  await expect(page.locator('.leyenda-rol')).toContainText('en ventanilla');

  // Panel de la médica: ausencias y bloqueos
  await page.getByRole('button', { name: /Ver Dra\. Rocío Quispe Huamán/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Vacaciones, licencias y capacitaciones');
  await expect(page.getByLabel('CMP')).toHaveValue('045821');
});

test('la médica ve su agenda del día y su rol del mes (spec 013)', async ({ page }) => {
  await ingresar(page, MEDICA.dni, MEDICA.contrasena);
  await page.getByRole('link', { name: /Mi agenda/ }).first().click();
  await expect(page).toHaveURL(/medico/);
  await expect(page.getByRole('heading', { name: 'Dra. Rocío Quispe Huamán' })).toBeVisible();
  await expect(page.locator('.turno-hoy')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mi rol del mes' })).toBeVisible();
  await expect(page.locator('.dia-mini').first()).toBeVisible();

  // Si ya atendió a alguien hoy, puede ver lo que registró (signos, CIE-10, indicaciones).
  const ver = page.getByRole('button', { name: 'Ver atención' });
  if (await ver.count()) {
    await ver.first().click();
    await expect(page.getByRole('dialog')).toContainText('Diagnóstico CIE-10');
    await expect(page.getByLabel('Indicaciones para el paciente')).not.toHaveValue('');
  }
});
