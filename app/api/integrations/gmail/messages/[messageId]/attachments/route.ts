import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getGoogleAccessToken, GoogleReauthorizationRequired } from "@/lib/email/google-token";

type GmailPart = {
  mimeType?: string;
  body?: { attachmentId?: string; data?: string; size?: number };
  parts?: GmailPart[];
};

function findImagePart(part: GmailPart | undefined, attachmentId: string): GmailPart | null {
  if (!part) return null;
  if (part.body?.attachmentId === attachmentId) return part;
  for (const child of part.parts ?? []) {
    const found = findImagePart(child, attachmentId);
    if (found) return found;
  }
  return null;
}

export async function GET(request: Request, context: { params: Promise<{ messageId: string }> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const { messageId } = await context.params;
  const attachmentId = new URL(request.url).searchParams.get("attachmentId") ?? "";
  if (!/^[a-zA-Z0-9_-]{1,200}$/.test(messageId) || !/^[a-zA-Z0-9_-]{1,300}$/.test(attachmentId)) {
    return NextResponse.json({ error: "Invalid attachment reference." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: message } = await admin.from("email_messages")
    .select("account_id")
    .eq("user_id", user.id)
    .eq("provider_message_id", messageId)
    .maybeSingle();
  if (!message) return NextResponse.json({ error: "Message not found." }, { status: 404 });

  const { data: account } = await admin.from("email_accounts")
    .select("id")
    .eq("id", message.account_id)
    .eq("user_id", user.id)
    .eq("provider_id", "gmail")
    .eq("connection_status", "connected")
    .maybeSingle();
  if (!account) return NextResponse.json({ error: "Reconnect Gmail to view this image." }, { status: 409 });

  try {
    const accessToken = await getGoogleAccessToken(admin, user.id, account.id);
    const messageResponse = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}?format=full`, {
      headers: { authorization: `Bearer ${accessToken}` }, cache: "no-store",
    });
    if (!messageResponse.ok) return NextResponse.json({ error: "Gmail could not verify this attachment." }, { status: 502 });
    const full = await messageResponse.json() as { payload?: GmailPart };
    const part = findImagePart(full.payload, attachmentId);
    const mimeType = part?.mimeType ?? "";
    if (!part || !/^image\/(png|jpeg|gif|webp|bmp|avif)$/i.test(mimeType)) {
      return NextResponse.json({ error: "Unsupported email image." }, { status: 415 });
    }

    const attachmentResponse = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`, {
      headers: { authorization: `Bearer ${accessToken}` }, cache: "no-store",
    });
    if (!attachmentResponse.ok) return NextResponse.json({ error: "Could not retrieve this email image." }, { status: 502 });
    const attachment = await attachmentResponse.json() as { data?: string; size?: number };
    if (!attachment.data || (attachment.size ?? 0) > 8 * 1024 * 1024) {
      return NextResponse.json({ error: "Email image is missing or too large." }, { status: 413 });
    }
    const bytes = Buffer.from(attachment.data.replace(/-/g, "+").replace(/_/g, "/"), "base64");
    if (bytes.byteLength > 8 * 1024 * 1024) return NextResponse.json({ error: "Email image is too large." }, { status: 413 });
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": mimeType.toLowerCase(),
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch (error) {
    if (error instanceof GoogleReauthorizationRequired) return NextResponse.json({ error: error.message }, { status: 409 });
    return NextResponse.json({ error: "Unable to retrieve this image." }, { status: 502 });
  }
}
