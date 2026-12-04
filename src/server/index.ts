import { loadConfig } from '../config/env.js';
import { createApp } from './app.js';

const config = loadConfig();
const { app, db } = createApp(config);

const server = app.listen(config.port, config.host, () => {
  console.log(`[web3-ai-sec-lab] Server running at http://${config.host}:${config.port}`);
  console.log(
    `[web3-ai-sec-lab] Mode=${config.verificationMode} | AI=${
      config.ai.enabled ? `${config.ai.model} (${config.ai.baseUrl})` : 'local-heuristic-fallback'
    } | DB=${config.dbPath}`
  );
});

function shutdown(signal: string): void {
  console.log(`[web3-ai-sec-lab] Received ${signal}, shutting down gracefully...`);
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => {
    db.close();
    process.exit(1);
  }, 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
