import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getGoogleAccessToken, GoogleReauthorizationRequired } from "@/lib/email/google-token";
import { sendIdempotently } from "@/lib/email/send-idempotently.mjs";
import { GMAIL_SEND_SCOPE } from "@/lib/email/google-oauth";

export const runtime = "nodejs";

type SendInput = {
  accountId?: string;
  idempotencyKey?: string;
  to?: string;
  cc?: string;
  bcc?: string;
  subject?: string;
  body?: string;
};
const EMAIL = /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function headerValue(value: string) {
  return value.replace(/[\r\n]+/g, " ").trim();
}
function parseRecipients(value: string) {
  const addresses = value.split(/[;,]/).map((part) => part.trim()).filter(Boolean);
  if (addresses.length > 30 || addresses.some((address) => !EMAIL.test(address))) {
    throw new Error("Enter valid email addresses, separated by commas.");
  }
  return addresses;
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  let input: SendInput;
  try { input = await request.json() as SendInput; }
  catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  if (!input.idempotencyKey || !UUID.test(input.idempotencyKey)) {
    return NextResponse.json({ error: "A valid client-generated idempotency key is required." }, { status: 400 });
  }

  try {
    const to = parseRecipients(input.to ?? "");
    const cc = parseRecipients(input.cc ?? "");
    const bcc = parseRecipients(input.bcc ?? "");
    const subject = headerValue(input.subject ?? "");
    const body = input.body ?? "";
    if (!to.length) return NextResponse.json({ error: "Add at least one recipient." }, { status: 400 });
    if (!subject && !body.trim()) return NextResponse.json({ error: "Add a subject or message before sending." }, { status: 400 });
    if (subject.length > 998 || body.length > 100_000) return NextResponse.json({ error: "Message is too long." }, { status: 400 });

    const admin = createAdminClient();
    let accountQuery = admin.from("email_accounts").select("id,email_address,granted_scopes")
      .eq("user_id", user.id).eq("provider_id", "gmail").eq("connection_status", "connected");
    if (input.accountId) accountQuery = accountQuery.eq("id", input.accountId);
    const { data: account } = await accountQuery.order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!account) return NextResponse.json({ error: "Connect a Gmail account first." }, { status: 404 });
    if (!account.granted_scopes.includes(GMAIL_SEND_SCOPE)) {
      return NextResponse.json({ error: "Reconnect Gmail and grant the Gmail send permission before sending." }, { status: 409, headers: { "cache-control": "no-store" } });
    }

    const accessToken = await getGoogleAccessToken(admin, user.id, account.id);
    const requestHash = createHash("sha256").update(JSON.stringify({
      accountId: account.id, to, cc, bcc, subject, body,
    })).digest("hex");
    const messageIdHeader = `<mailo.${input.idempotencyKey}@mailo.app>`;
    let reservationId = "";
    let providerErrorMessage = "";

    const result = await sendIdempotently({
      requestHash,
      reserve: async () => {
        const { data: inserted, error: insertError } = await admin.from("email_send_requests")
          .insert({
            user_id: user.id,
            account_id: account.id,
            idempotency_key: input.idempotencyKey,
            request_hash: requestHash,
            message_id_header: messageIdHeader,
            status: "pending",
          })
          .select("id,status,request_hash,provider_message_id,message_id_header,created_at,reconciliation_attempts,last_reconciled_at")
          .maybeSingle();

        if (!insertError && inserted) {
          reservationId = inserted.id;
          return { created: true, status: inserted.status, requestHash: inserted.request_hash };
        }
        if (insertError?.code !== "23505") {
          throw new Error("Could not reserve this send request safely.");
        }

        const { data: existing, error: lookupError } = await admin.from("email_send_requests")
          .select("id,status,request_hash,provider_message_id")
          .eq("user_id", user.id)
          .eq("account_id", account.id)
          .eq("idempotency_key", input.idempotencyKey)
          .maybeSingle();
        if (lookupError || !existing) throw new Error("Could not verify the previous send request.");
        reservationId = existing.id;
        return {
          created: false,
          status: existing.status,
          requestHash: existing.request_hash,
          messageId: existing.provider_message_id,
        };
      },
      claimFailed: async () => {
        const { data, error } = await admin.from("email_send_requests")
          .update({ status: "pending", failure_status: null, updated_at: new Date().toISOString() })
          .eq("id", reservationId)
          .eq("status", "failed")
          .select("id")
          .maybeSingle();
        return !error && Boolean(data);
      },
      send: async () => {
        const headers = [
          `To: ${to.join(", ")}`,
          ...(cc.length ? [`Cc: ${cc.join(", ")}`] : []),
          ...(bcc.length ? [`Bcc: ${bcc.join(", ")}`] : []),
          `Subject: =?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`,
          `Message-ID: ${messageIdHeader}`,
          "MIME-Version: 1.0",
          "Content-Type: text/plain; charset=UTF-8",
          "Content-Transfer-Encoding: base64",
        ];
        const raw = Buffer.from(headers.join("\r\n") + "\r\n\r\n" + Buffer.from(body, "utf8").toString("base64"), "utf8").toString("base64url");
        const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
          method: "POST",
          headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
          body: JSON.stringify({ raw }),
          cache: "no-store",
        });
        if (!response.ok) {
          const error = await response.json().catch(() => ({})) as { error?: { message?: string } };
          providerErrorMessage = error.error?.message ?? "Gmail could not send this message.";
          const definitiveFailure = response.status >= 400 && response.status < 500
            && ![408, 425, 429].includes(response.status);
          return { ok: false, definitiveFailure, errorStatus: response.status };
        }
        const sent = await response.json() as { id?: string };
        return { ok: true, messageId: sent.id ?? null };
      },
      markSent: async (messageId) => {
        const { error } = await admin.from("email_send_requests")
          .update({ status: "sent", provider_message_id: messageId, failure_status: null, updated_at: new Date().toISOString() })
          .eq("id", reservationId)
          .eq("status", "pending");
        if (error) throw new Error("Gmail accepted the message, but Mailo could not save its send receipt. The request is locked to prevent duplicate sending.");
      },
      markFailed: async (errorStatus) => {
        const { error } = await admin.from("email_send_requests")
          .update({ status: "failed", failure_status: errorStatus, updated_at: new Date().toISOString() })
          .eq("id", reservationId)
          .eq("status", "pending");
        if (error) throw new Error("Gmail rejected the message, but Mailo could not update the send status.");
      },
    });

    if (result.status === "conflict") {
      return NextResponse.json({ error: "This idempotency key was already used for different message contents.", code: "IDEMPOTENCY_KEY_REUSED" }, { status: 409 });
    }
    if (result.status === "pending") {
      return NextResponse.json({ error: "The previous send attempt may still be processing. Mailo will not send it again automatically.", code: "SEND_PENDING" }, { status: 409 });
    }
    if (result.status === "unconfirmed") {
      return NextResponse.json({ error: "Gmail Sent did not confirm this message after repeated checks. It was not resent. Check Sent manually before creating a new send.", code: "SEND_UNCONFIRMED" }, { status: 409 });
    }
    if (result.status === "failed") {
      return NextResponse.json({ error: providerErrorMessage || "Gmail rejected the message. Review it and try again.", code: "SEND_REJECTED" }, { status: 502 });
    }
    if (result.status !== "sent") {
      return NextResponse.json({ error: "The send request could not be confirmed safely.", code: "SEND_PENDING" }, { status: 409 });
    }
    return NextResponse.json({ ok: true, messageId: result.messageId, replayed: result.replayed });
  } catch (error) {
    if (error instanceof GoogleReauthorizationRequired) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not send this message." }, { status: 502 });
  }
}
