import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getGoogleAccessToken, GoogleReauthorizationRequired } from "@/lib/email/google-token";

type GmailPart = {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPart[];
};
type GmailFullMessage = {
  id: string;
  payload?: GmailPart & { headers?: Array<{ name: string; value: string }> };
};

function decodeBody(data?: string) {
  if (!data) return "";
  try {
    return Buffer.from(data.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
  } catch {
    return "";
  }
}

function collectBodies(part?: GmailPart, result = { html: "", text: "" }) {
  if (!part) return result;
  const decoded = decodeBody(part.body?.data);
  if (part.mimeType === "text/html" && decoded && !result.html) result.html = decoded;
  if (part.mimeType === "text/plain" && decoded && !result.text) result.text = decoded;
  for (const child of part.parts ?? []) collectBodies(child, result);
  return result;
}

function headerValue(headers: Array<{ name: string; value: string }> = [], name: string) {
  return headers.find((header) => header.name.toLowerCase() === name.toLowerCase())?.value ?? "";
}

export async function GET(_request: Request, context: { params: Promise<{ messageId: string }> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const { messageId } = await context.params;
  if (!messageId || messageId.length > 200 || !/^[a-zA-Z0-9_-]+$/.test(messageId)) {
    return NextResponse.json({ error: "Invalid message ID." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: message } = await admin.from("email_messages")
    .select("account_id,provider_message_id")
    .eq("user_id", user.id)
    .eq("provider_message_id", messageId)
    .maybeSingle();
  if (!message) return NextResponse.json({ error: "Message not found in this mailbox." }, { status: 404 });

  const { data: account } = await admin.from("email_accounts")
    .select("id,connection_status")
    .eq("id", message.account_id)
    .eq("user_id", user.id)
    .eq("provider_id", "gmail")
    .eq("connection_status", "connected")
    .maybeSingle();
  if (!account) return NextResponse.json({ error: "Reconnect Gmail to read this message." }, { status: 409 });

  try {
    const accessToken = await getGoogleAccessToken(admin, user.id, account.id);
    const response = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}?format=full`,
      { headers: { authorization: `Bearer ${accessToken}` }, cache: "no-store" },
    );
    if (!response.ok) return NextResponse.json({ error: "Gmail could not retrieve the full message. Try syncing and opening it again." }, { status: 502 });

    const full = await response.json() as GmailFullMessage;
    const headers = full.payload?.headers ?? [];
    const bodies = collectBodies(full.payload);
    return NextResponse.json({
      id: full.id,
      from: headerValue(headers, "From"),
      to: headerValue(headers, "To"),
      cc: headerValue(headers, "Cc"),
      date: headerValue(headers, "Date"),
      bodyHtml: bodies.html,
      bodyText: bodies.text || bodies.html.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;/gi, "'").replace(/\s+/g, " ").trim(),
    });
  } catch (error) {
    if (error instanceof GoogleReauthorizationRequired) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    return NextResponse.json({ error: "Unable to retrieve this message right now." }, { status: 502 });
  }
}
