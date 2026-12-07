import { expect, hasPreviewAudio, test } from '../support/fixtures.ts';

test.describe('web pública', () => {
  test('inicio, catálogo con filtros en la URL y ficha de un beat @movil', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText('Midnight Drill').first()).toBeVisible();

    await page.goto('/beats?genre=trap');
    await expect(page.getByText('Neon Rain')).toBeVisible();
    await expect(page.getByText('Golden Hour')).toHaveCount(0);

    await page.goto('/beats/golden-hour');
    await expect(page.getByRole('heading', { level: 1, name: 'Golden Hour' })).toBeVisible();
    await expect(page).toHaveTitle(/Golden Hour · 92 BPM/);
    // Un solo título y una sola descripción: los metadatos por defecto del HTML se retiran.
    expect(await page.locator('head title').count()).toBe(1);
    expect(await page.locator('head meta[name=description]').count()).toBe(1);
    await expect(page.getByRole('button', { name: 'Añadir al carrito' })).toHaveCount(4);

    // La portada llega por /media de la API (redirección firmada al almacenamiento) y se pinta: CSP y CORP correctas.
    const cover = page.getByRole('img', { name: 'Portada de Golden Hour' });
    await expect(cover).toHaveAttribute('src', /^http:\/\/localhost:\d+\/media\/covers\//);
    await expect.poll(() => cover.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  });

  test('el reproductor sigue sonando al navegar', async ({ page }) => {
    test.skip(!hasPreviewAudio(), 'Sin ffmpeg no hay audio de prueba');
    await page.goto('/beats');
    await page.getByRole('button', { name: /Reproducir/ }).first().click();
    await expect(page.getByRole('button', { name: /Pausar/ }).first()).toBeVisible();
    await page.getByRole('navigation', { name: 'Principal' }).first().getByRole('link', { name: 'Licencias' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: /Pausar/ }).first()).toBeVisible();
  });

  test('contacto: validación y envío', async ({ page }) => {
    await page.goto('/contacto');
    await page.getByRole('button', { name: /Enviar/ }).click();
    await expect(page.getByText(/obligatori|Indica|al menos/i).first()).toBeVisible();
    await page.getByLabel(/Nombre/).fill('Laura E2E');
    await page.getByLabel(/Correo/).fill('laura@e2e.test');
    await page.getByLabel(/Asunto/).fill('Beat a medida');
    await page.getByLabel(/Mensaje/).fill('Hola, me interesa un beat personalizado para mi EP.');
    await page.getByRole('button', { name: /Enviar/ }).click();
    await expect(page.getByText(/recibido|enviado|Gracias/i).first()).toBeVisible();
  });

  test('una ruta inexistente muestra la página 404', async ({ page }) => {
    await page.goto('/no-existe');
    await expect(page.getByText(/no encontrada|no existe/i).first()).toBeVisible();
  });
});
