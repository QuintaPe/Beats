import { expect, hasPreviewAudio, loginAdmin, test } from '../support/fixtures.ts';

test.describe('web pública', () => {
  test('inicio, catálogo con filtros en la URL y ficha de un beat @movil', async ({ page }) => {
    // Portada (D-45): estudio → tres apartados → productos → beats destacados → contacto.
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Servicios musicales y producción' })).toBeVisible();
    await expect(page).toHaveTitle('Servicios musicales y producción · MPR Beats');
    const areas = page.getByRole('region', { name: '¿Qué necesitas?' });
    for (const name of ['Servicios online', 'Estudio en Palma', 'Productos digitales']) {
      await expect(areas.getByRole('link', { name })).toBeVisible();
    }
    await expect(page.getByRole('region', { name: 'Productos digitales' }).getByRole('link', { name: 'Drumkit E2E' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Beats destacados' }).getByText('Midnight Drill')).toBeVisible();
    await expect(page.getByRole('heading', { name: '¿Tienes un proyecto en mente?' })).toBeVisible();
    await areas.getByRole('link', { name: 'Estudio en Palma' }).click();
    await expect(page).toHaveURL(/\/estudio$/);

    // Licencias cuelga de Beats: ruta «Beats / Licencias» y «Beats» marcado en el menú.
    await page.goto('/licencias');
    await expect(page.getByRole('main').getByRole('link', { name: 'Beats', exact: true })).toBeVisible();
    await expect(page.locator('nav[aria-label=Principal] a[aria-current=page]').first()).toHaveText('Beats');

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
    await page.getByRole('navigation', { name: 'Principal' }).first().getByRole('link', { name: 'Estudio' }).click();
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

  test('servicios: precio visible, sin compra, y la consulta llega al panel con el servicio', async ({ page, browser }) => {
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Principal' }).first().getByRole('link', { name: 'Servicios online' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Servicios online' })).toBeVisible();
    await expect(page).toHaveTitle(/Servicios online/);
    // «Beats personalizados»: el E2E del panel edita otros servicios (comparten la BD).
    const card = page.getByRole('listitem', { name: 'Beats personalizados', exact: true });
    await expect(card).toContainText('130,00 €');
    await expect(card).toContainText('por beat personalizado');
    // El contenido completo está en el desplegable; ningún servicio se puede añadir al carrito.
    await expect(card.getByText('Desarrollo de una instrumental original.')).toBeHidden();
    await card.getByText('Ver qué incluye').click();
    await expect(card.getByText('Desarrollo de una instrumental original.')).toBeVisible();
    await expect(page.getByRole('button', { name: /carrito|Comprar|Pagar/i })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Información importante antes de contratar' })).toBeVisible();

    // «Consultar este servicio» abre el contacto con el servicio elegido y el asunto propuesto.
    await card.getByRole('link', { name: 'Consultar este servicio' }).click();
    await expect(page).toHaveURL(/\/contacto\?servicio=beats-personalizados$/);
    await expect(page.getByRole('radio', { name: 'Beats personalizados' })).toBeChecked();
    await expect(page.getByLabel(/Asunto/)).toHaveValue('Consulta: Beats personalizados');
    await page.getByLabel(/Nombre/).fill('Rafa E2E');
    await page.getByLabel(/Correo/).fill('rafa@e2e.test');
    await page.getByLabel(/Instagram o teléfono/).fill('@rafa.e2e');
    await page.getByLabel(/Mensaje/).fill('Hola, busco un beat personalizado para mi próximo single.');
    await page.getByRole('button', { name: /Enviar/ }).click();
    await expect(page.getByText(/recibido|enviado|Gracias/i).first()).toBeVisible();

    // En el panel aparece con el servicio y el contacto alternativo, y el filtro por servicio lo encuentra.
    const admin = await browser.newPage();
    await loginAdmin(admin);
    await admin.goto('/admin/mensajes');
    await admin.getByRole('combobox', { name: 'Filtrar por servicio' }).selectOption({ label: 'Beats personalizados' });
    const row = admin.getByRole('row', { name: /Rafa E2E/ });
    await expect(row).toContainText('Beats personalizados');
    await row.getByRole('link', { name: 'Consulta: Beats personalizados' }).click();
    await expect(admin.getByText('@rafa.e2e')).toBeVisible();
    await admin.close();
  });

  test('estudio: paquetes comparables y consulta @movil', async ({ page }) => {
    await page.goto('/estudio');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    for (const name of ['Express', 'Doble', 'Emergente', 'Horas adicionales']) {
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    }
    await expect(page.getByText('120,00 €')).toBeVisible();
    await page.getByRole('group', { name: 'Horas adicionales' }).getByRole('link', { name: 'Consultar' }).click();
    await expect(page.getByLabel(/Asunto/)).toHaveValue('Consulta: Horas adicionales');
  });

  test('una ruta inexistente muestra la página 404', async ({ page }) => {
    await page.goto('/no-existe');
    await expect(page.getByText(/no encontrada|no existe/i).first()).toBeVisible();
  });
});
