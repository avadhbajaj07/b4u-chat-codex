import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

export function checkCronRequest(request: Request): NextResponse | undefined {
  const secret = process.env.AUTOMATION_CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "Cron is not configured" }, { status: 503 });

  const expected = Buffer.from(secret);
  const supplied = Buffer.from(request.headers.get("x-cron-secret") ?? "");
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}
