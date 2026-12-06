import { drainEmailOutbox } from "@/lib/email/outbox";

/**
 * Sweeps the email outbox: anything an in-request drain missed (a crash, a deploy, a retry) goes
 * out here. Called by Vercel Cron (vercel.json), which sends `Authorization: Bearer $CRON_SECRET`.
 * Closed unless CRON_SECRET is set.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const result = await drainEmailOutbox(100);
  return Response.json(result);
}
