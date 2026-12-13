import { cachedHealth } from "../../health-check.mjs";
import { rateRequest, limitedResponse } from "../../resource-limits.mjs";
import { healthCheck as redisHealth } from "../../redis.mjs";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;
export async function GET(request) {
  const rate = await rateRequest("health", request, 6); if (!rate.allowed) return limitedResponse(rate.retryAfter);
  const result = await cachedHealth();
  const redis = await redisHealth();
  return Response.json({ ...result, redis }, { status: result.status === "operational" ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
