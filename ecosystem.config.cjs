/**
 * PM2 (ADR-0011, docs/12-despliegue.md). En el VPS el repositorio vive en ~/apps/beats y el proceso se llama `beats`,
 * que es lo que usa ~/bin/deploy.sh (git reset + npm install + npm run build + pm2 restart beats).
 * Primer arranque: pm2 start ecosystem.config.cjs && pm2 save
 */
const { existsSync } = require('node:fs');
const { homedir } = require('node:os');

/**
 * El Node de AlmaLinux trae ICU reducida (solo inglés): fechas y precios `es-ES` salen en inglés e `Intl.Segmenter`
 * (lo usa satori para las imágenes para compartir) tumba el proceso con SIGSEGV. Con los datos completos de ICU de la
 * misma versión mayor en ~/icu se corrige sin cambiar de Node (docs/12-despliegue.md § ICU). Si el archivo no
 * coincide con el ICU del Node instalado (p. ej. tras actualizarlo), no se pasa y la API avisa en el log.
 */
const icuDir = `${homedir()}/icu`;
const icuFile = `${icuDir}/icudt${process.versions.icu.split('.')[0]}l.dat`;
const icuEnv = existsSync(icuFile) ? { NODE_ICU_DATA: icuDir } : {};

module.exports = {
  apps: [
    {
      name: 'beats',
      cwd: __dirname + '/apps/api',
      script: 'dist/server.js',
      // Variables y secretos en apps/api/.env (permisos 600, fuera de git). Plantilla: apps/api/.env.example
      node_args: '--env-file=.env --enable-source-maps',
      env: { NODE_ENV: 'production', ...icuEnv },
      max_memory_restart: '300M',
      // La API termina los correos y previews en curso antes de salir (hasta 25 s).
      kill_timeout: 30000,
      // Si no arranca (configuración incorrecta), no reintentar en bucle.
      min_uptime: 10000,
      max_restarts: 10,
      time: true,
    },
  ],
};
