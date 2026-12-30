import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { securityHeaders } from "@/lib/bff/security-headers";
import { buildAppConfig } from "@/lib/config/server";

export const dynamic = "force-dynamic";

export function GET(): NextResponse {
  return NextResponse.json(buildAppConfig(), {
    headers: {
      "Cache-Control": "public, max-age=300",
      "X-Request-Id": randomUUID(),
      ...securityHeaders(),
    },
  });
}
