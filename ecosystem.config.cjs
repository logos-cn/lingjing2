const path = require('path')

module.exports = {
  apps: [
    {
      name: 'lingjing-backend',
      cwd: path.resolve(__dirname, 'backend'),
      script: 'dist/server.js',
      env: {
        NODE_ENV: 'production',
      },
      autorestart: true,
      max_restarts: 10,
      restart_delay: 2000,
      max_memory_restart: '512M',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      error_file: '/home/devuser/.pm2/logs/lingjing-backend-error.log',
      out_file: '/home/devuser/.pm2/logs/lingjing-backend-out.log',
      merge_logs: true,
    },
  ],
}
