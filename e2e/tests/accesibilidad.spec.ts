import { expect, test } from '../support/fixtures.ts';

test.describe('accesibilidad', () => {
  test('saltar al contenido con el teclado', async ({ page }) => {
    await page.goto('/beats');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Saltar al contenido' });
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#contenido$/);
  });

  test('el foco siempre es visible', async ({ page }) => {
    await page.goto('/');
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab');
      const outline = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return 'body';
        const cs = getComputedStyle(el);
        // Anillo con box-shadow y contorno (transparente) que el modo de alto contraste hace visible.
        const ring = cs.boxShadow !== 'none' || (cs.outlineStyle !== 'none' && cs.outlineColor !== 'rgba(0, 0, 0, 0)');
        const forced = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0;
        return ring && forced ? 'ok' : `${el.tagName} "${el.textContent?.trim().slice(0, 30)}" sin foco visible`;
      });
      expect(outline === 'ok' || outline === 'body', outline).toBe(true);
    }
  });

  test('formularios etiquetados e imágenes con alt', async ({ page }) => {
    await page.goto('/registro');
    // Todos los campos tienen un nombre accesible.
    for (const input of await page.locator('input:not([type=hidden])').all()) {
      expect(await input.evaluate((el) => (el as HTMLInputElement).labels?.length ?? 0)).toBeGreaterThan(0);
    }
    // Las imágenes de la página tienen alt (vacío si son decorativas).
    await page.goto('/beats');
    await expect(page.locator('img:not([alt])')).toHaveCount(0);
  });

  test('un único h1 por página pública', async ({ page }) => {
    for (const path of ['/', '/servicios-online', '/estudio', '/productos', '/productos/drumkit-e2e', '/beats', '/beats/neon-rain', '/licencias', '/sobre-nosotros', '/contacto', '/carrito']) {
      await page.goto(path);
      await expect(page.locator('h1')).toHaveCount(1);
    }
  });
});
