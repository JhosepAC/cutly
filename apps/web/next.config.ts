import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
import type { NextConfig } from "next";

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
    const security = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    ];

    if (process.env.NODE_ENV === "production") {
      security.push({
        key: "Strict-Transport-Security",
        value: "max-age=63072000; includeSubDomains; preload",
      });
    }

    return [{ source: "/(.*)", headers: security }];
  },
};

export default nextConfig;
