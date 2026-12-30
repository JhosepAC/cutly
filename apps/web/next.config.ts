import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
import type { NextConfig } from "next";
import { SITE_SECURITY_HEADERS } from "./src/lib/bff/security-headers";

// El repositorio usa un único `.env` en la raíz. Next.js solo carga `.env*`
// desde el directorio de la app, así que completamos las variables que falten
// sin sobrescribir las que ya estén definidas en el entorno o en apps/web.
const rootEnvFile = path.join(process.cwd(), "../../.env");

if (existsSync(rootEnvFile)) {
  const rootEnv = parseEnv(readFileSync(rootEnvFile, "utf8"));

  for (const [key, value] of Object.entries(rootEnv)) {
    process.env[key] ??= value;
  }
}

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(process.cwd(), "../../"),
  poweredByHeader: false,
  reactStrictMode: true,
  async headers() {
    // La CSP vive en `src/proxy.ts` (páginas, con nonce) y en `securityHeaders()`
    // (API); aquí solo se aplican las cabeceras estáticas para no duplicar CSP.
    const security = Object.entries(SITE_SECURITY_HEADERS).map(([key, value]) => ({
      key,
      value,
    }));

    return [{ source: "/(.*)", headers: security }];
  },
};

export default nextConfig;
