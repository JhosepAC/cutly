/**
 * Arranca el segundo servidor web de los E2E (F11) en el puerto 3001 con el
 * feature flag de fondos IA activado.
 *
 * Espera a que el servidor principal (que ejecuta `pnpm build && pnpm start`)
 * esté sano para reutilizar el mismo build de Next.js y evitar compilar dos
 * veces. Mantiene `next start` como proceso hijo y lo detiene al recibir
 * SIGTERM/SIGINT.
 */

import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const port = Number(process.env.AI_E2E_PORT ?? 3001);
const mainHealth = process.env.PLAYWRIGHT_MAIN_HEALTH ?? "http://127.0.0.1:3000/api/v1/health";

async function waitFor(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (response.ok) {
        return;
      }
    } catch {
      // El servidor principal todavía está compilando o arrancando.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timeout esperando ${url}`);
}

await waitFor(mainHealth, 170_000);

const nextBin = require.resolve("next/dist/bin/next");
const child = spawn(process.execPath, [nextBin, "start", "--port", String(port)], {
  cwd: appDir,
  stdio: "inherit",
  env: {
    ...process.env,
    FEATURE_AI_BACKGROUNDS: "true",
    APP_ORIGIN: process.env.APP_ORIGIN_AI ?? `http://127.0.0.1:${port}`,
  },
});

const stop = (signal) => {
  if (!child.killed) {
    child.kill(signal);
  }
};

process.on("SIGTERM", () => stop("SIGTERM"));
process.on("SIGINT", () => stop("SIGINT"));
child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
