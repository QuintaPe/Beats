/**
 * PM2 (ADR-0011, docs/12-despliegue.md). En el VPS el repositorio vive en ~/apps/beats y el proceso se llama `beats`,
 * que es lo que usa ~/bin/deploy.sh (git reset + npm install + npm run build + pm2 restart beats).
 * Primer arranque: pm2 start ecosystem.config.cjs && pm2 save
 */
module.exports = {
  apps: [
    {
      name: 'beats',
      cwd: __dirname + '/apps/api',
      script: 'dist/server.js',
      // Variables y secretos en apps/api/.env (permisos 600, fuera de git). Plantilla: apps/api/.env.example
      node_args: '--env-file=.env --enable-source-maps',
      env: { NODE_ENV: 'production' },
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
