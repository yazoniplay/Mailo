import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getGoogleAccessToken, GoogleReauthorizationRequired } from "@/lib/email/google-token";

export const runtime = "nodejs";

type SendInput = { accountId?: string; to?: string; cc?: string; bcc?: string; subject?: string; body?: string };
const EMAIL = /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/;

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
    if (!account.granted_scopes.includes("https://www.googleapis.com/auth/gmail.modify")) {
      return NextResponse.json({ error: "Reconnect Gmail to enable sending and mailbox actions." }, { status: 409 });
    }

    const accessToken = await getGoogleAccessToken(admin, user.id, account.id);
    const headers = [
      `To: ${to.join(", ")}`,
      ...(cc.length ? [`Cc: ${cc.join(", ")}`] : []),
      ...(bcc.length ? [`Bcc: ${bcc.join(", ")}`] : []),
      `Subject: =?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`,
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
      return NextResponse.json({ error: error.error?.message ?? "Gmail could not send this message." }, { status: 502 });
    }
    const sent = await response.json() as { id?: string };
    return NextResponse.json({ ok: true, messageId: sent.id });
  } catch (error) {
    if (error instanceof GoogleReauthorizationRequired) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not send this message." }, { status: 400 });
  }
}
