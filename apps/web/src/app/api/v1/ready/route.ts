import { NextResponse } from "next/server";
import { checkAiService } from "@/lib/ai-health";
import { securityHeaders } from "@/lib/bff/security-headers";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const ai = await checkAiService();
  const ready = ai !== "unavailable";

  return NextResponse.json(
    {
      status: ready ? "ok" : "degraded",
      service: "web",
      checks: { ai },
      timestamp: new Date().toISOString(),
    },
    {
      status: ready ? 200 : 503,
      headers: { "Cache-Control": "no-store", ...securityHeaders() },
    },
  );
}
