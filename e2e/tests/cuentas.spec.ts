import { expect, loginAdmin, register, test } from '../support/fixtures.ts';

test.describe('cuentas', () => {
  test('registro, perfil, cierre de sesión y vuelta a entrar', async ({ page }) => {
    const email = await register(page);
    await page.waitForURL(/\/cuenta/);
    await page.getByRole('tab', { name: 'Perfil' }).click();
    await page.getByLabel(/Nombre/).fill('Cliente Renombrado');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Cliente Renombrado' })).toBeVisible();

    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await page.waitForURL('/');
    await page.goto('/cuenta');
    await page.waitForURL(/\/entrar/);
    await page.getByLabel(/Correo/).fill(email);
    await page.getByLabel(/Contraseña/).fill('Cliente-e2e-2026!');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await page.waitForURL(/\/cuenta/);
  });

  test('credenciales incorrectas: mensaje genérico', async ({ page }) => {
    await page.goto('/entrar');
    await page.getByLabel(/Correo/).fill('nadie@e2e.test');
    await page.getByLabel(/Contraseña/).fill('Incorrecta-2026!');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.getByText(/incorrect/i).first()).toBeVisible();
  });

  test('un cliente no puede entrar al panel ni a su API', async ({ page }) => {
    await register(page);
    await page.waitForURL(/\/cuenta/);
    await page.goto('/admin');
    await expect(page).not.toHaveURL(/\/admin/);
    const res = await page.request.get('/api/v1/admin/orders');
    expect(res.status()).toBe(403);
  });

  test('el admin entra al panel', async ({ page }) => {
    await loginAdmin(page);
    await expect(page.getByRole('navigation', { name: 'Administración' })).toBeVisible();
  });
});
