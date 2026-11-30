import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function apiErrorTerminalLogger(): Plugin {
  return {
    name: 'awaaz-api-error-logger',
    configureServer(server) {
      server.middlewares.use('/api/dev-log', (req, res, next) => {
        if (req.method !== 'POST') {
          next();
          return;
        }
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body) as {
              service?: string;
              message?: string;
              timestamp?: string;
            };
            const ts = parsed.timestamp || new Date().toISOString();
            const svc = parsed.service || 'ExternalAPI';
            const msg = parsed.message || 'Unknown error';
            console.error(`\x1b[31m[Awaaz API ERROR]\x1b[0m [${ts}] [${svc}] ${msg}`);
          } catch {
            console.error(`\x1b[31m[Awaaz API ERROR]\x1b[0m ${body}`);
          }
          res.statusCode = 204;
          res.end();
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), apiErrorTerminalLogger()],
  server: {
    port: 5173,
    host: true,
  },
});
