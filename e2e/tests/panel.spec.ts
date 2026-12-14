import { confirmPayment, confirmRefund, createPendingOrder, db, expect, loginAdmin, register, test } from '../support/fixtures.ts';

test.describe('panel de administración', () => {
  test('venta → detalle → reembolso confirmado por Stripe → licencias anuladas', async ({ browser }) => {
    // Un cliente compra una licencia.
    const client = await browser.newPage();
    const email = await register(client);
    await client.waitForURL(/\/cuenta/);
    const orderId = await createPendingOrder(email, 'golden-hour', 'basic');
    const pi = await confirmPayment(orderId);

    // El admin la ve en Ventas, la busca y abre el detalle.
    const admin = await browser.newPage();
    await loginAdmin(admin);
    await admin.getByRole('navigation', { name: 'Administración' }).getByRole('link', { name: 'Ventas' }).click();
    await admin.getByRole('searchbox', { name: 'Buscar pedidos' }).fill(email);
    await admin.getByRole('link', { name: /P-E2E-/ }).first().click();
    await expect(admin.getByText(email).first()).toBeVisible();
    await expect(admin.getByText('Pagado').first()).toBeVisible();

    // El diálogo de reembolso exige motivo. Con una clave de Stripe de prueba falsa la solicitud falla con un error claro.
    await admin.getByRole('button', { name: 'Reembolsar' }).click();
    const dialog = admin.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Reembolsar' }).click();
    await expect(dialog.getByText(/motivo/i).first()).toBeVisible();
    await admin.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // Stripe confirma el reembolso (desde el panel o desde su dashboard): pedido reembolsado y licencia anulada.
    await confirmRefund(pi);
    await admin.reload();
    await expect(admin.getByText('Reembolsado').first()).toBeVisible();
    await client.goto('/cuenta');
    await expect(client.getByText(/anulada|revocada/i).first()).toBeVisible();
    await expect(client.getByRole('link', { name: /MP3/ })).toHaveCount(0);
  });

  test('usuarios: desactivar, reactivar y eliminar una cuenta', async ({ browser, page }) => {
    const client = await browser.newPage();
    const email = await register(client);
    await client.waitForURL(/\/cuenta/);
    await client.close();

    await loginAdmin(page);
    await page.goto(`/admin/usuarios?q=${encodeURIComponent(email)}`);
    const row = page.getByRole('row').filter({ hasText: email });
    await expect(row).toBeVisible();
    // La fila del propio administrador no tiene acciones.
    await page.goto(`/admin/usuarios?q=${encodeURIComponent('admin')}`);
    await expect(page.getByRole('row').filter({ hasText: 'Admin' }).first().getByRole('button')).toHaveCount(0);
    await page.goto(`/admin/usuarios?q=${encodeURIComponent(email)}`);

    await row.getByRole('button', { name: 'Desactivar' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Desactivar' }).click();
    await expect(row.getByText('Bloqueado')).toBeVisible();
    await row.getByRole('button', { name: 'Reactivar' }).click();
    await expect(row.getByRole('button', { name: 'Desactivar' })).toBeVisible();

    await row.getByRole('button', { name: /^Eliminar a / }).click();
    const dialog = page.getByRole('dialog', { name: 'Eliminar usuario' });
    await expect(dialog).toContainText(email);
    await dialog.getByRole('button', { name: 'Eliminar' }).click();
    await expect(page.getByText('Usuario eliminado')).toBeVisible();
    await expect(row).toHaveCount(0);
  });

  test('liberar la reserva de una exclusiva', async ({ page }) => {
    // Un cliente tiene abierto el pago de la exclusiva (pedido pendiente con reserva).
    const email = await register(page);
    await page.waitForURL(/\/cuenta/);
    const orderId = await createPendingOrder(email, 'concrete-jungle', 'exclusive');
    const c = db();
    const beat = (await c.execute("SELECT id FROM beats WHERE slug = 'concrete-jungle'")).rows[0]!;
    await c.execute({
      sql: "UPDATE beats SET availability = 'reserved', reserved_order_id = ?, reserved_until = ? WHERE id = ?",
      args: [orderId, new Date(Date.now() + 20 * 60_000).toISOString(), String(beat.id)],
    });
    c.close();
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await page.waitForURL('/');
    await loginAdmin(page);
    await page.goto(`/admin/beats/${beat.id}`);
    await page.getByRole('button', { name: /Liberar/ }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: /Liberar/ }).click();
    await expect(page.getByText('Reserva liberada: el pago en curso se ha cancelado')).toBeVisible();
    // El pedido del cliente queda cancelado: ya no puede pagarse.
    const after = db();
    expect((await after.execute({ sql: 'SELECT status FROM orders WHERE id = ?', args: [orderId] })).rows[0]!.status).toBe('cancelled');
    after.close();
  });

  test('servicios: editar con vista previa, reordenar y ocultar', async ({ page }) => {
    await loginAdmin(page);
    await page.getByRole('navigation', { name: 'Administración' }).getByRole('link', { name: 'Servicios' }).click();
    const online = page.getByRole('region', { name: 'Servicios online' });
    await expect(online.getByRole('row')).toHaveCount(6); // cabecera + 5 servicios de la carga inicial
    await expect(online.getByText('50,00 € por canción')).toBeVisible();

    // Editar: el contenido se previsualiza con su formato (subtítulos y listas).
    await online.getByRole('row', { name: /Master online/ }).getByRole('button', { name: 'Editar' }).click();
    const form = page.locator('form', { has: page.getByRole('heading', { name: /Editar «Master online»/ }) });
    await form.getByLabel('Contenido').fill('## Qué incluye\n- Ecualización\n- Limitación');
    await expect(form.getByRole('heading', { name: 'Qué incluye' })).toBeVisible();
    await expect(form.getByRole('listitem')).toHaveCount(2);
    // Sin precio hace falta el texto del precio.
    await form.getByLabel('Precio (€)').fill('');
    await form.getByLabel('Texto del precio').fill('');
    await form.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(form.getByText(/Sin precio, indica qué mostrar/).first()).toBeVisible();
    await form.getByLabel('Precio (€)').fill('35');
    await form.getByLabel('Activo (visible en la web)').uncheck();
    await form.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(form).toBeHidden();
    const master = online.getByRole('row', { name: /Master online/ });
    await expect(master).toContainText('35,00 €');
    await expect(master).toContainText('Oculto');

    // Reordenar: «Master online» sube al primer puesto.
    await online.getByRole('button', { name: 'Subir Master online' }).click();
    await expect(online.getByRole('row').nth(1)).toContainText('Master online');
    await page.reload();
    await expect(page.getByRole('region', { name: 'Servicios online' }).getByRole('row').nth(1)).toContainText('Master online');
    await page.screenshot({ path: 'e2e/.results/servicios-panel.png', fullPage: true });
  });

  test('productos: crear un borrador, ver qué falta para publicarlo y editar sus textos', async ({ page }) => {
    await loginAdmin(page);
    await page.getByRole('navigation', { name: 'Administración' }).getByRole('link', { name: 'Productos' }).click();
    await expect(page.getByRole('link', { name: 'Drumkit E2E' })).toBeVisible();

    await page.getByRole('link', { name: 'Nuevo producto' }).click();
    await page.getByLabel('Tipo').selectOption('vocal_template');
    await page.getByLabel('Título').fill('Plantilla E2E');
    await page.getByLabel('Condiciones de uso').fill('Uso personal y comercial.');
    await page.getByRole('button', { name: 'Crear producto' }).click();
    await page.waitForURL(/\/admin\/productos\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Plantilla E2E' })).toBeVisible();
    await expect(page.getByText('Falta la portada')).toBeVisible();
    await expect(page.getByText('Falta el archivo que se entrega')).toBeVisible();
    await expect(page.getByText('El precio debe ser mayor que 0')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Publicar' })).toBeDisabled();

    // Poner precio quita ese aviso; un borrador no aparece en la tienda.
    await page.getByLabel('Precio (€)').fill('24,99');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByText('El precio debe ser mayor que 0')).toBeHidden();
    const res = await page.request.get('/api/v1/products/plantilla-e2e');
    expect(res.status()).toBe(404);

    // Textos de la página pública.
    await page.getByRole('link', { name: '← Productos' }).click();
    await page.getByRole('button', { name: 'Textos de la página' }).click();
    await page.getByLabel('Introducción').fill('Sonidos y plantillas listos para descargar.');
    await page.getByRole('button', { name: 'Guardar textos' }).click();
    await page.goto('/productos');
    await expect(page.getByText('Sonidos y plantillas listos para descargar.')).toBeVisible();
  });
});
