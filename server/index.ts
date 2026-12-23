import { createBackendApp } from './app.js';
import { getSettings } from './db.js';

async function bootstrap() {
  const app = await createBackendApp({ isElectron: false });
  const port = Number(process.env.PORT ?? getSettings().port ?? 3847);

  app.listen(port, '127.0.0.1', () => {
    console.log(`[Many Muse Server] Running at http://127.0.0.1:${port}`);
    console.log(`[Many Muse Gateway] OpenAI/Muse API: http://127.0.0.1:${port}/v1/pool/status`);
    console.log(`[Many Muse MCP]     JSON-RPC 2.0:    http://127.0.0.1:${port}/mcp`);
  });
}

bootstrap().catch((err) => {
  console.error('[Many Muse Server] Failed to start:', err);
  process.exit(1);
});
