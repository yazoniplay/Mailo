import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getGoogleAccessToken, GoogleReauthorizationRequired } from "@/lib/email/google-token";
import type { EmailAction } from "@/lib/email/contracts";

const actions = new Set<EmailAction>(["archive", "trash", "mark-read", "mark-unread", "star", "unstar"]);

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const input = await request.json().catch(() => null) as { accountId?: string; messageIds?: string[]; action?: EmailAction } | null;
  if (!input?.accountId || !Array.isArray(input.messageIds) || !input.messageIds.length || input.messageIds.length > 50 || !input.action || !actions.has(input.action)) {
    return NextResponse.json({ error: "Invalid message action." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: account } = await admin.from("email_accounts").select("id,granted_scopes")
    .eq("id", input.accountId).eq("user_id", user.id).eq("provider_id", "gmail")
    .eq("connection_status", "connected").maybeSingle();
  if (!account) return NextResponse.json({ error: "Connected Gmail account not found." }, { status: 404 });
  if (!account.granted_scopes.includes("https://www.googleapis.com/auth/gmail.modify")) {
    return NextResponse.json({ error: "Reconnect Gmail to enable mailbox actions." }, { status: 409 });
  }

  const { data: ownedMessages } = await admin.from("email_messages")
    .select("provider_message_id,labels").eq("user_id", user.id).eq("account_id", account.id)
    .in("provider_message_id", input.messageIds);
  const ids = (ownedMessages ?? []).map((item) => item.provider_message_id);
  if (!ids.length || ids.length !== new Set(input.messageIds).size) {
    return NextResponse.json({ error: "One or more selected messages were not found in this mailbox." }, { status: 404 });
  }

  try {
    const accessToken = await getGoogleAccessToken(admin, user.id, account.id);
    const results = await Promise.all(ids.map(async (id) => {
      if (input.action === "trash") {
        return fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}/trash`, {
          method: "POST", headers: { authorization: `Bearer ${accessToken}` }, cache: "no-store",
        });
      }
      const addLabelIds = input.action === "mark-unread" ? ["UNREAD"]
        : input.action === "star" ? ["STARRED"] : [];
      const removeLabelIds = input.action === "archive" ? ["INBOX"]
        : input.action === "mark-read" ? ["UNREAD"]
        : input.action === "unstar" ? ["STARRED"] : [];
      return fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}/modify`, {
        method: "POST",
        headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
        body: JSON.stringify({ addLabelIds, removeLabelIds }),
        cache: "no-store",
      });
    }));
    if (results.some((response) => !response.ok)) {
      return NextResponse.json({ error: "Gmail could not complete every selected action. Sync and try again." }, { status: 502 });
    }

    for (const item of ownedMessages ?? []) {
      let labels = [...(item.labels ?? [])];
      if (input.action === "archive") labels = labels.filter((label) => label !== "INBOX");
      if (input.action === "trash") labels = [...new Set([...labels.filter((label) => label !== "INBOX"), "TRASH"])];
      if (input.action === "mark-read") labels = labels.filter((label) => label !== "UNREAD");
      if (input.action === "mark-unread") labels = [...new Set([...labels, "UNREAD"])];
      if (input.action === "star") labels = [...new Set([...labels, "STARRED"])];
      if (input.action === "unstar") labels = labels.filter((label) => label !== "STARRED");
      await admin.from("email_messages").update({
        labels, folder_ids: labels,
        is_read: !labels.includes("UNREAD"),
        is_starred: labels.includes("STARRED"),
      }).eq("user_id", user.id).eq("account_id", account.id).eq("provider_message_id", item.provider_message_id);
    }

    return NextResponse.json({ ok: true, affected: ids.length });
  } catch (error) {
    if (error instanceof GoogleReauthorizationRequired) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    return NextResponse.json({ error: "Gmail action failed. Try syncing the mailbox again." }, { status: 502 });
  }
}
