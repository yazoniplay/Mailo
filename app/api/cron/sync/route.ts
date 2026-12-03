import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { syncGmailAccount } from "@/lib/email/gmail-sync";
import { GoogleReauthorizationRequired } from "@/lib/email/google-token";

export const runtime = "nodejs";
export const maxDuration = 60;

function isAuthorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization") ?? "";
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(authorization);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

async function runSync(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const admin = createAdminClient();
  const staleBefore = new Date(Date.now() - 29 * 60 * 1000).toISOString();
  const { data: accounts, error } = await admin.from("email_accounts")
    .select("id,user_id")
    .eq("provider_id", "gmail")
    .eq("connection_status", "connected")
    .or(`last_synced_at.is.null,last_synced_at.lt.${staleBefore}`)
    .order("last_synced_at", { ascending: true, nullsFirst: true })
    .limit(25);

  if (error) return NextResponse.json({ error: "Could not load accounts for scheduled sync." }, { status: 500 });

  const results: { accountId: string; ok: boolean; synced?: number; error?: string }[] = [];
  for (const account of accounts ?? []) {
    try {
      const result = await syncGmailAccount(admin, account.user_id, account.id);
      results.push({ accountId: account.id, ok: true, synced: result.synced });
    } catch (caught) {
      const reauthorization = caught instanceof GoogleReauthorizationRequired;
      await admin.from("email_sync_state").upsert({
        account_id: account.id,
        user_id: account.user_id,
        sync_status: "error",
        last_attempt_at: new Date().toISOString(),
        last_error_code: reauthorization ? "REAUTH_REQUIRED" : "SCHEDULED_SYNC_FAILED",
      }, { onConflict: "account_id" });
      results.push({
        accountId: account.id,
        ok: false,
        error: reauthorization ? "reauthorization_required" : "sync_failed",
      });
    }
  }

  return NextResponse.json({
    ok: true,
    scheduledAt: new Date().toISOString(),
    processed: results.length,
    succeeded: results.filter((result) => result.ok).length,
    failed: results.filter((result) => !result.ok).length,
    results,
  });
}

export async function GET(request: Request) {
  return runSync(request);
}
export async function POST(request: Request) {
  return runSync(request);
}
