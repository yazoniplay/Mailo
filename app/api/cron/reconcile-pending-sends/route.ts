import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { getGoogleAccessToken } from "@/lib/email/google-token";
import { fetchWithProviderRetry } from "@/lib/email/provider-fetch.mjs";
import { reconcilePendingSend } from "@/lib/email/reconcile-pending-send.mjs";

export const runtime = "nodejs";
export const maxDuration = 60;

type GmailList = { messages?: { id: string }[] };
type GmailMessage = { id: string; payload?: { headers?: { name: string; value: string }[] } };

function isAuthorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization") ?? "";
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(authorization);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

async function findSentMessage(accessToken: string, messageIdHeader: string) {
  const messageId = messageIdHeader.replace(/^<|>$/g, "");
  const query = `in:sent rfc822msgid:${messageId}`;
  const listResponse = await fetchWithProviderRetry(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages?q=" + encodeURIComponent(query) + "&maxResults=5",
    { headers: { authorization: "Bearer " + accessToken }, cache: "no-store" },
  );
  if (!listResponse.ok) throw new Error("Gmail Sent search failed (HTTP " + listResponse.status + ").");
  const list = await listResponse.json() as GmailList;

  for (const candidate of list.messages ?? []) {
    const response = await fetchWithProviderRetry(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/" + encodeURIComponent(candidate.id) + "?format=metadata&metadataHeaders=Message-ID",
      { headers: { authorization: "Bearer " + accessToken }, cache: "no-store" },
    );
    if (!response.ok) throw new Error("Gmail Sent verification failed (HTTP " + response.status + ").");
    const message = await response.json() as GmailMessage;
    const actualMessageId = message.payload?.headers
      ?.find((header) => header.name.toLowerCase() === "message-id")?.value.trim();
    if (actualMessageId?.toLowerCase() === messageIdHeader.toLowerCase()) {
      return { id: message.id };
    }
  }
  return null;
}

async function run(request: Request) {
  if (!isAuthorized(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  const admin = createAdminClient();
  const now = Date.now();
  const staleBefore = new Date(now - 120_000).toISOString();
  const retryBefore = new Date(now - 120_000).toISOString();
  const { data: pending, error } = await admin.from("email_send_requests")
    .select("id,user_id,account_id,message_id_header,created_at,reconciliation_attempts,last_reconciled_at")
    .eq("status", "pending")
    .lt("created_at", staleBefore)
    .or(`last_reconciled_at.is.null,last_reconciled_at.lt.${retryBefore}`)
    .order("created_at", { ascending: true })
    .limit(10);

  if (error) return NextResponse.json({ error: "Could not load pending send requests." }, { status: 500 });

  const results: { id: string; status: string; attempts?: number; error?: string }[] = [];
  for (const row of pending ?? []) {
    try {
      const accessToken = await getGoogleAccessToken(admin, row.user_id, row.account_id);
      const result = await reconcilePendingSend({
        createdAt: row.created_at,
        lastReconciledAt: row.last_reconciled_at,
        reconciliationAttempts: row.reconciliation_attempts ?? 0,
        messageIdHeader: row.message_id_header,
        now,
        findSentMessage: (messageId) => findSentMessage(accessToken, messageId),
        markSent: async (providerMessageId, checkedAt) => {
          const { data, error: updateError } = await admin.from("email_send_requests")
            .update({
              status: "sent",
              provider_message_id: providerMessageId,
              failure_status: null,
              reconciliation_attempts: (row.reconciliation_attempts ?? 0) + 1,
              last_reconciled_at: checkedAt,
              updated_at: checkedAt,
            })
            .eq("id", row.id)
            .eq("status", "pending")
            .eq("reconciliation_attempts", row.reconciliation_attempts ?? 0)
            .select("id")
            .maybeSingle();
          if (updateError) throw new Error("Could not save reconciled Gmail send receipt.");
          if (!data) throw new Error("Pending send changed during reconciliation; it will be checked again.");
        },
        recordNotFound: async ({ attempts, checkedAt, status, previousAttempts }) => {
          const { data, error: updateError } = await admin.from("email_send_requests")
            .update({
              status,
              reconciliation_attempts: attempts,
              last_reconciled_at: checkedAt,
              updated_at: checkedAt,
            })
            .eq("id", row.id)
            .eq("status", "pending")
            .eq("reconciliation_attempts", previousAttempts)
            .select("id")
            .maybeSingle();
          if (updateError) throw new Error("Could not save Gmail send reconciliation attempt.");
          return Boolean(data);
        },
      });
      results.push({ id: row.id, status: result.status, ...("attempts" in result ? { attempts: result.attempts } : {}) });
    } catch (caught) {
      results.push({
        id: row.id,
        status: "deferred",
        error: caught instanceof Error ? caught.message : "Gmail reconciliation failed.",
      });
    }
  }

  return NextResponse.json({
    ok: true,
    checkedAt: new Date(now).toISOString(),
    processed: results.length,
    confirmed: results.filter((item) => item.status === "sent").length,
    unconfirmed: results.filter((item) => item.status === "unconfirmed").length,
    deferred: results.filter((item) => item.status === "deferred").length,
    results,
  });
}

export async function GET(request: Request) {
  return run(request);
}
export async function POST(request: Request) {
  return run(request);
}
