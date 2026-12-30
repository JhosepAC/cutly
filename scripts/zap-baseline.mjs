#!/usr/bin/env node
/**
 * Escaneo ZAP reproducible para CI/local (F15).
 *
 * - `baseline`: spider + escaneo pasivo (`zap-baseline.py`), sin fricción ni
 *   mutaciones sobre el flujo normal.
 * - `active`: escaneo activo controlado (`zap-full-scan.py`) solo contra local
 *   o hosts incluidos explícitamente en `ZAP_ACTIVE_ALLOWED_HOSTS`, y exige
 *   `ZAP_ACTIVE_CONFIRM=1` para evitar lanzarlo por accidente contra terceros.
 *
 * El script puede arrancar el servidor Next.js de producción en un puerto
 * efímero (`--start-server`) o apuntar a `--target`/`ZAP_TARGET_URL`. Los
 * informes HTML/JSON/Markdown quedan en `--report-dir` y el proceso falla si
 * ZAP detecta un FAIL o si el informe contiene alertas de riesgo alto/crítico.
 *
 * Limitación local: requiere Docker operativo (imagen `zaproxy/zap-stable`)
 * y, en Windows/macOS, Docker Desktop con integración de puertos. En este
 * entorno de desarrollo sin daemon de Docker la ejecución real se delega al job
 * `zap-baseline` de CI y sus artefactos.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdir, readFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import process from "node:process";

const ROOT = path.resolve(import.meta.dirname, "..");
const APPS_WEB = path.join(ROOT, "apps", "web");
const ZAP_IMAGE = process.env.ZAP_IMAGE ?? "zaproxy/zap-stable:2.17.1";
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "host.docker.internal", "::1"]);

function parseArgs(argv) {
  const options = {
    mode: "baseline",
    startServer: false,
    target: process.env.ZAP_TARGET_URL ?? "",
    reportDir: process.env.ZAP_REPORT_DIR ?? path.join(ROOT, "artifacts", "zap"),
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--mode") {
      options.mode = argv[index + 1] ?? "";
      index += 1;
    } else if (arg === "--start-server") {
      options.startServer = true;
    } else if (arg === "--target") {
      options.target = argv[index + 1] ?? "";
      index += 1;
    } else if (arg === "--report-dir") {
      options.reportDir = argv[index + 1] ?? "";
      index += 1;
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        "Uso: node scripts/zap-baseline.mjs [--mode baseline|active] [--start-server] [--target URL] [--report-dir DIR]",
      );
      process.exit(0);
    } else {
      console.error(`Opción desconocida: ${arg}`);
      process.exit(2);
    }
  }
  return options;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (address && typeof address === "object") {
          resolve(address.port);
        } else {
          reject(new Error("No se pudo reservar un puerto efímero"));
        }
      });
    });
  });
}

async function waitForHealth(url, child, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  let exited = false;
  child.once("exit", () => {
    exited = true;
  });
  while (Date.now() < deadline) {
    if (exited) {
      throw new Error("El servidor Next.js terminó antes de estar listo");
    }
    try {
      const response = await fetch(`${url}/api/v1/health`);
      if (response.ok) {
        return;
      }
    } catch {
      // El servidor aún arranca.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`El servidor Next.js no respondió en ${timeoutMs} ms`);
}

function stopServer(child) {
  if (child.exitCode !== null) {
    return;
  }
  child.kill();
  setTimeout(() => {
    if (child.exitCode === null) {
      child.kill("SIGKILL");
    }
  }, 3_000).unref();
}

async function startWebServer(port) {
  if (!existsSync(path.join(APPS_WEB, ".next"))) {
    throw new Error("No existe apps/web/.next; ejecuta `pnpm --filter @cutly/web build` antes.");
  }
  const nextBin = path.join(APPS_WEB, "node_modules", "next", "dist", "bin", "next");
  const child = spawn(
    process.execPath,
    [nextBin, "start", "--hostname", "0.0.0.0", "--port", String(port)],
    {
      cwd: APPS_WEB,
      env: {
        ...process.env,
        NODE_ENV: "production",
        NEXT_TELEMETRY_DISABLED: "1",
        SESSION_SECRET: process.env.SESSION_SECRET ?? "zap-session-secret-0123456789abcdef0123",
        CSRF_SECRET: process.env.CSRF_SECRET ?? "zap-csrf-secret-0123456789abcdef012345",
        IP_HASH_SALT: process.env.IP_HASH_SALT ?? "zap-ip-hash-salt-0123456789abcdef",
        FEATURE_AI_BACKGROUNDS: "false",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  child.stdout.on("data", (chunk) => process.stdout.write(`[web] ${chunk}`));
  child.stderr.on("data", (chunk) => process.stderr.write(`[web] ${chunk}`));
  await waitForHealth(`http://127.0.0.1:${port}`, child);
  return child;
}

function validateActiveTarget(target) {
  const url = new URL(target);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("El objetivo debe usar http o https");
  }
  if (process.env.ZAP_ACTIVE_CONFIRM !== "1") {
    throw new Error(
      "El escaneo activo exige ZAP_ACTIVE_CONFIRM=1 y un objetivo local/autorizado explícitamente.",
    );
  }
  const allowlist = new Set(
    (process.env.ZAP_ACTIVE_ALLOWED_HOSTS ?? "")
      .split(",")
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean),
  );
  const host = url.hostname.toLowerCase();
  if (!LOCAL_HOSTS.has(host) && !allowlist.has(host)) {
    throw new Error(
      `Host ${host} no permitido para escaneo activo. Añádelo a ZAP_ACTIVE_ALLOWED_HOSTS solo si tienes autorización.`,
    );
  }
}

function runZap(mode, target, reportDir, prefix) {
  const script = mode === "active" ? "zap-full-scan.py" : "zap-baseline.py";
  const reportArgs = ["-J", `${prefix}.json`, "-r", `${prefix}.html`, "-w", `${prefix}.md`];
  const scanArgs =
    mode === "active"
      ? ["-t", target, ...reportArgs, "-m", "1", "-T", "15", "-I"]
      : ["-t", target, ...reportArgs, "-m", "1", "-T", "10", "-I"];

  const volume = `${path.resolve(reportDir)}:/zap/wrk/:rw`;
  const args = [
    "run",
    "--rm",
    "--add-host=host.docker.internal:host-gateway",
    "-v",
    volume,
    ZAP_IMAGE,
    script,
    ...scanArgs,
  ];

  console.log(`Ejecutando ZAP ${mode} contra ${target} (${ZAP_IMAGE})`);
  const result = spawnSync("docker", args, { stdio: "inherit", cwd: ROOT });
  if (result.error) {
    if (result.error.code === "ENOENT") {
      throw new Error(
        "Docker no está instalado o no está en PATH. Instala Docker o ejecuta este script en el job CI `zap-baseline`.",
      );
    }
    throw result.error;
  }
  return result.status ?? 3;
}

async function summarizeReport(reportPath) {
  const raw = await readFile(reportPath, "utf8");
  const report = JSON.parse(raw);
  const counts = { high: 0, medium: 0, low: 0, info: 0 };
  const highAlerts = [];
  for (const site of report.site ?? []) {
    for (const alert of site.alerts ?? []) {
      const risk = Number(alert.riskcode ?? 0);
      if (risk >= 3) {
        counts.high += 1;
        highAlerts.push({
          name: alert.name,
          url: alert.url,
          solution: alert.solution,
        });
      } else if (risk === 2) {
        counts.medium += 1;
      } else if (risk === 1) {
        counts.low += 1;
      } else {
        counts.info += 1;
      }
    }
  }
  return { counts, highAlerts };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.mode !== "baseline" && options.mode !== "active") {
    throw new Error("--mode debe ser `baseline` o `active`");
  }

  const reportDir = path.resolve(options.reportDir);
  await mkdir(reportDir, { recursive: true });
  try {
    // El contenedor ZAP corre con otro UID y escribe informes y `zap.yaml` en
    // `/zap/wrk`; el directorio debe ser escribible por ese usuario.
    await chmod(reportDir, 0o777);
  } catch {
    // En Windows/macOS con Docker Desktop el volumen comparte el usuario del host.
  }

  let child = null;
  let target = options.target;
  if (options.startServer) {
    const port = await freePort();
    child = await startWebServer(port);
    target = `http://host.docker.internal:${port}`;
    console.log(`Servidor web de producción listo en el puerto efímero ${port}.`);
  }
  if (!target) {
    throw new Error("Indica --target/`ZAP_TARGET_URL` o usa --start-server.");
  }
  if (options.mode === "active") {
    validateActiveTarget(target);
  }

  try {
    const prefix = `zap-${options.mode}`;
    const status = runZap(options.mode, target, reportDir, prefix);
    const reportPath = path.join(reportDir, `${prefix}.json`);
    if (!existsSync(reportPath)) {
      console.error(`ZAP no generó el informe esperado: ${reportPath}`);
      process.exitCode = 3;
      return;
    }
    const { counts, highAlerts } = await summarizeReport(reportPath);
    console.log(
      `Resumen ZAP ${options.mode}: altas ${counts.high}, medias ${counts.medium}, bajas ${counts.low}, info ${counts.info}. Informe: ${reportPath}`,
    );
    if (highAlerts.length > 0) {
      for (const alert of highAlerts) {
        console.error(`  [ALTO] ${alert.name} — ${alert.url}`);
      }
    }
    if (status === 1 || status === 3) {
      console.error(`ZAP terminó con código ${status} (FAIL/error).`);
      process.exitCode = 1;
    } else if (counts.high > 0) {
      console.error(
        "El informe contiene hallazgos de riesgo alto; revisa y corrige antes de continuar.",
      );
      process.exitCode = 1;
    } else if (status === 2) {
      console.warn(
        "ZAP devolvió 2 (avisos/medios presentes, sin FAIL altos); se conservan en el informe.",
      );
    }
  } finally {
    if (child) {
      stopServer(child);
    }
  }
}

void main().catch((error) => {
  console.error(String(error instanceof Error ? error.message : error));
  process.exitCode = 1;
});
