import { confirmPayment, createPendingOrder, createPendingProductOrder, db, expect, latestOrderOf, register, test } from '../support/fixtures.ts';
import { E2E } from '../support/env.ts';

const licenseCards = (page: import('@playwright/test').Page) => page.locator('section[aria-labelledby=licencias-title] li');

test.describe('compra', () => {
  test('carrito → registro → pago → licencias y descargas', async ({ page }) => {
    // Carrito sin sesión: añadir, cambiar de licencia (una por beat) y ver el total calculado por el servidor.
    await page.goto('/beats/midnight-drill');
    await licenseCards(page).filter({ hasText: 'Basic License' }).getByRole('button', { name: 'Añadir al carrito' }).click();
    await licenseCards(page).filter({ hasText: 'Premium License' }).getByRole('button', { name: 'Cambiar a esta licencia' }).click();
    await expect(page.getByRole('link', { name: /Carrito, 1 artículo/ })).toBeVisible();
    await page.goto('/carrito');
    await expect(page.getByText('Premium License')).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Resumen del pedido' })).toContainText('49,99');

    // Pagar exige cuenta: registro desde el carrito y vuelta a él.
    await page.getByRole('link', { name: 'Créala en un minuto' }).click();
    await page.waitForURL(/\/registro/);
    const email = `comprador-${Date.now()}@e2e.test`;
    await page.getByLabel(/Nombre/).fill('Comprador E2E');
    await page.getByLabel(/Correo/).fill(email);
    await page.getByLabel(/Contraseña/).fill('Cliente-e2e-2026!');
    await page.getByRole('button', { name: 'Crear cuenta' }).click();
    await page.waitForURL(/\/carrito$/);
    await page.getByRole('button', { name: /^Pagar/ }).click();

    let orderId: string;
    if (E2E.stripeKey) {
      // Clave de test real: la API crea una sesión de Stripe Checkout de verdad.
      await page.waitForURL(/checkout\.stripe\.com/, { timeout: 30_000 });
      orderId = (await latestOrderOf(email))!.id;
    } else {
      // Sin clave: Stripe rechaza la petición y la web lo explica sin perder el carrito.
      await expect(page.getByText('No se pudo iniciar el pago')).toBeVisible({ timeout: 30_000 });
      expect((await latestOrderOf(email))!.status).toBe('failed');
      orderId = await createPendingOrder(email, 'midnight-drill', 'premium');
    }

    // Stripe confirma el pago por webhook firmado; la página de vuelta lo detecta.
    await confirmPayment(orderId);
    await page.goto(`/compra/completada?pedido=${orderId}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Ya es tuyo' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Carrito vacío' })).toBeVisible();

    // Biblioteca: archivos de la licencia (MP3 + WAV) y contrato.
    await page.getByRole('link', { name: 'Ir a mis descargas' }).click();
    await expect(page.getByText('Premium License')).toBeVisible();
    await expect(page.getByRole('link', { name: /MP3/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /WAV/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /Stems/ })).toHaveCount(0);

    const mp3 = await page.getByRole('link', { name: /MP3/ }).getAttribute('href');
    const dl = await page.request.get(mp3!, { maxRedirects: 0 });
    expect(dl.status()).toBe(302);
    expect(dl.headers().location).toMatch(/^http:\/\/localhost:4012\/private\/beats\/.+X-Amz-Signature=/);

    // El contrato se abre primero en un modal (vista previa desde un blob:) y desde ahí se descarga.
    await page.getByRole('button', { name: 'Ver contrato (PDF)' }).click();
    const viewer = page.getByRole('dialog', { name: 'Contrato de licencia' });
    const download = viewer.getByRole('link', { name: 'Descargar' });
    await expect(download).toHaveAttribute('href', /^blob:/); // el PDF ya se ha cargado
    // Con visor de PDF integrado, iframe; sin él (Chromium sin interfaz, Chrome en Android), abrir en otra pestaña.
    await expect(viewer.locator('iframe[src^="blob:"]').or(viewer.getByRole('link', { name: 'Abrir en otra pestaña' }))).toBeVisible();
    await expect(download).toHaveAttribute('download', /^licencia-.+\.pdf$/);
    const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
    expect(file.suggestedFilename()).toMatch(/^licencia-.+\.pdf$/);
    const { readFile } = await import('node:fs/promises');
    expect((await readFile((await file.path())!)).subarray(0, 5).toString()).toBe('%PDF-');
    await viewer.getByRole('button', { name: 'Cerrar' }).click();
    await expect(viewer).toBeHidden();

    await page.getByRole('tab', { name: 'Pedidos' }).click();
    await expect(page.getByText('Pagado')).toBeVisible();

    // Una licencia ya comprada no se puede volver a comprar.
    await page.goto('/beats/midnight-drill');
    await licenseCards(page).filter({ hasText: 'Premium License' }).getByRole('button', { name: 'Añadir al carrito' }).click();
    await page.goto('/carrito');
    await expect(page.getByText('Ya tienes esta licencia para este beat.')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Pagar/ })).toBeDisabled();
  });

  test('producto digital: ficha → carrito → pago → descarga con sus condiciones, sin contrato PDF', async ({ page }) => {
    // Desde el menú: la tienda agrupa por tipo y enlaza a la ficha.
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Productos' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'El arsenal del estudio' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Drumkits' })).toBeVisible();
    await page.getByRole('link', { name: 'Drumkit E2E', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Drumkit E2E' })).toBeVisible();
    // Las condiciones van plegadas en un desplegable.
    await page.getByText('Condiciones de uso').click();
    await expect(page.getByText('Prohibida la reventa de los sonidos.')).toBeVisible();

    await page.getByRole('button', { name: 'Añadir al carrito' }).click();
    await expect(page.getByRole('link', { name: /Carrito, 1 artículo/ })).toBeVisible();
    await expect(page.getByRole('link', { name: 'En el carrito · Ver carrito' })).toBeVisible();

    const email = await register(page, '/carrito');
    await page.waitForURL(/\/carrito$/);
    await expect(page.getByRole('link', { name: 'Drumkit E2E' })).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Resumen del pedido' })).toContainText('19,99');

    await page.getByRole('button', { name: /^Pagar/ }).click();
    let orderId: string;
    if (E2E.stripeKey) {
      // Clave de test real: la API crea una sesión de Stripe Checkout con la línea del producto.
      await page.waitForURL(/checkout\.stripe\.com/, { timeout: 30_000 });
      orderId = (await latestOrderOf(email))!.id;
    } else {
      await expect(page.getByText('No se pudo iniciar el pago')).toBeVisible({ timeout: 30_000 });
      orderId = await createPendingProductOrder(email, 'drumkit-e2e');
    }
    // Stripe confirma el pago por webhook firmado.
    await confirmPayment(orderId);
    await page.goto(`/compra/completada?pedido=${orderId}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Ya es tuyo' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Carrito vacío' })).toBeVisible();

    await page.getByRole('link', { name: 'Ir a mis descargas' }).click();
    const zip = page.getByRole('link', { name: /Archivo del producto \(ZIP\)/ });
    await expect(zip).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ver contrato (PDF)' })).toHaveCount(0);
    await page.getByText('Condiciones de uso').click();
    await expect(page.getByText('Prohibida la reventa de los sonidos.')).toBeVisible();
    const dl = await page.request.get((await zip.getAttribute('href'))!, { maxRedirects: 0 });
    expect(dl.status()).toBe(302);
    expect(dl.headers().location).toMatch(/^http:\/\/localhost:4012\/private\/documents\/drumkit-e2e\.zip\?.*X-Amz-Signature=/);

    // Ya comprado: no se puede volver a comprar.
    await page.goto('/productos/drumkit-e2e');
    await page.getByRole('button', { name: 'Añadir al carrito' }).click();
    await page.goto('/carrito');
    await expect(page.getByText('Ya tienes este producto')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Pagar/ })).toBeDisabled();
  });

  test('beat reservado: no se puede comprar ninguna licencia', async ({ page }) => {
    const email = await register(page);
    await page.waitForURL(/\/cuenta/);
    const order = await createPendingOrder(email, 'lost-signal', 'exclusive');
    const c = db();
    await c.execute({
      sql: "UPDATE beats SET availability = 'reserved', reserved_order_id = ?, reserved_until = ? WHERE slug = 'lost-signal'",
      args: [order, new Date(Date.now() + 30 * 60_000).toISOString()],
    });
    c.close();
    await page.goto('/beats/lost-signal');
    await expect(page.getByText('Hay una compra de la licencia exclusiva en curso')).toBeVisible();
    await expect(page.getByRole('button', { name: 'No disponible ahora' })).toHaveCount(4);
  });

  test('enlace de descarga caducado → aviso en la cuenta', async ({ page }) => {
    await register(page);
    await page.waitForURL(/\/cuenta/);
    await page.goto('/api/v1/downloads/link/token-invalido');
    await page.waitForURL(/aviso=enlace-caducado/);
    await expect(page.getByText('Ese enlace de descarga ha caducado')).toBeVisible();
  });
});
