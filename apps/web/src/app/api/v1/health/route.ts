import { NextResponse } from "next/server";
import { securityHeaders } from "@/lib/bff/security-headers";

export const dynamic = "force-dynamic";

export function GET(): NextResponse {
  return NextResponse.json(
    {
      status: "ok",
      service: "web",
      version: "0.1.0",
      timestamp: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store", ...securityHeaders() } },
  );
}
