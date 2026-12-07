/**
 * Empaqueta el middleware del edge (src/edge/middleware.ts) en `apps/web/middleware.js`: un único archivo JavaScript
 * sin imports que Vercel despliega tal cual. Así Vercel no compila TypeScript (con TypeScript 7 su compilación del
 * middleware fallaba: MIDDLEWARE_INVOCATION_FAILED). El archivo se versiona; `npm run ci` comprueba que está al día.
 *   npm run build:middleware -w @beats/web
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const root = new URL('..', import.meta.url).pathname;
const out = mkdtempSync(join(tmpdir(), 'beats-mw-'));
try {
  await build({
    configFile: false,
    root,
    logLevel: 'warn',
    build: {
      lib: { entry: join(root, 'src/edge/middleware.ts'), formats: ['es'], fileName: () => 'middleware.js' },
      outDir: out,
      emptyOutDir: true,
      target: 'es2022',
      minify: false,
      sourcemap: false,
      copyPublicDir: false,
      reportCompressedSize: false,
    },
  });
  const file = join(out, 'middleware.js');
  const { config } = await import(pathToFileURL(file).href);
  if (!config?.matcher) throw new Error('El middleware debe exportar `config` con `matcher`');

  // Vercel lee `config` del código sin ejecutarlo: se reescribe como literal.
  let code = readFileSync(file, 'utf8');
  if (/^\s*import\s/m.test(code)) throw new Error('El middleware empaquetado no puede tener imports');
  code = code.replace(/^export\s*\{([^}]*)\};?\s*$/m, (_m, list) => {
    const names = list.split(',').map((s) => s.trim()).filter((s) => s && !/^config$/.test(s));
    return `export const config = ${JSON.stringify(config, null, 2)};\nexport { ${names.join(', ')} };\n`;
  });
  const before = code.length;
  code = code.replace(/^(?:var|let|const) config = \{[\s\S]*?\};\n/m, '');
  if (code.length === before) throw new Error('No se encontró la declaración original de `config`');
  const header = '// GENERADO por scripts/build-middleware.mjs a partir de src/edge/middleware.ts. No editar a mano.\n';
  writeFileSync(join(root, 'middleware.js'), header + code);
  console.log('middleware.js generado');
} finally {
  rmSync(out, { recursive: true, force: true });
}
