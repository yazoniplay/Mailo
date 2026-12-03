import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptProviderToken, encryptProviderToken } from "@/lib/email/token-crypto";
import { getGoogleOAuthConfig } from "@/lib/email/google-oauth";

type CredentialRow = {
  user_id: string;
  provider_id: string;
  encrypted_access_token: string | null;
  encrypted_refresh_token: string | null;
  access_token_expires_at: string | null;
  encryption_key_version: number;
};
type GmailList = { messages?: { id: string; threadId?: string }[]; nextPageToken?: string };
type GmailMessage = {
  id: string;
  threadId?: string;
  snippet?: string;
  internalDate?: string;
  labelIds?: string[];
  payload?: { headers?: { name: string; value: string }[] };
};

function parseAddress(value: string) {
  const match = value.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  return match
    ? { name: match[1].replace(/^["']|["']$/g, ""), address: match[2].trim() }
    : { address: value.trim() };
}

function header(message: GmailMessage, name: string) {
  return message.payload?.headers?.find((item) => item.name.toLowerCase() === name.toLowerCase())?.value ?? "";
}

async function refreshAccessToken(refreshToken: string) {
  const { clientId, clientSecret } = getGoogleOAuthConfig();
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Google token refresh failed.");
  return await response.json() as { access_token: string; expires_in: number };
}

export async function POST(_request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const admin = createAdminClient();
  const { data: account, error: accountError } = await admin
    .from("email_accounts")
    .select("id,email_address")
    .eq("user_id", user.id)
    .eq("provider_id", "gmail")
    .eq("connection_status", "connected")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (accountError || !account) return NextResponse.json({ error: "No connected Gmail account." }, { status: 404 });

  const { data: credentialData, error: credentialError } = await admin.rpc("mailo_read_provider_credentials", {
    p_account_id: account.id,
  });
  const credentials = (Array.isArray(credentialData) ? credentialData[0] : credentialData) as CredentialRow | null;
  if (credentialError || !credentials || credentials.user_id !== user.id || credentials.provider_id !== "gmail") {
    return NextResponse.json({ error: "Gmail credentials are unavailable." }, { status: 409 });
  }

  try {
    let accessToken = credentials.encrypted_access_token
      ? decryptProviderToken(credentials.encrypted_access_token, credentials.encryption_key_version)
      : "";
    const refreshToken = credentials.encrypted_refresh_token
      ? decryptProviderToken(credentials.encrypted_refresh_token, credentials.encryption_key_version)
      : "";
    const expiresAt = credentials.access_token_expires_at ? new Date(credentials.access_token_expires_at).getTime() : 0;

    if (!accessToken || expiresAt < Date.now() + 120_000) {
      if (!refreshToken) {
        await admin.from("email_accounts").update({ connection_status: "reauthorization_required" }).eq("id", account.id).eq("user_id", user.id);
        return NextResponse.json({ error: "Gmail needs to be reconnected." }, { status: 401 });
      }
      const refreshed = await refreshAccessToken(refreshToken);
      accessToken = refreshed.access_token;
      const { error } = await admin.rpc("mailo_store_provider_credentials", {
        p_account_id: account.id,
        p_user_id: user.id,
        p_provider_id: "gmail",
        p_encrypted_access_token: encryptProviderToken(accessToken),
        p_encrypted_refresh_token: null,
        p_access_token_expires_at: new Date(Date.now() + refreshed.expires_in * 1000).toISOString(),
        p_encryption_key_version: 1,
      });
      if (error) throw new Error("Could not save refreshed Gmail credentials.");
    }

    const listResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=50&q=in%3Ainbox%20newer_than%3A30d", {
      headers: { authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (!listResponse.ok) throw new Error("Gmail message listing failed.");
    const list = await listResponse.json() as GmailList;
    const ids = (list.messages ?? []).slice(0, 50);

    const normalized: Record<string, unknown>[] = [];
    for (let offset = 0; offset < ids.length; offset += 5) {
      const batch = await Promise.all(ids.slice(offset, offset + 5).map(async ({ id }) => {
        const response = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Subject&metadataHeaders=Date`, {
          headers: { authorization: `Bearer ${accessToken}` },
          cache: "no-store",
        });
        if (!response.ok) return null;
        const message = await response.json() as GmailMessage;
        const labels = message.labelIds ?? [];
        const date = message.internalDate ? new Date(Number(message.internalDate)).toISOString() : new Date().toISOString();
        return {
          user_id: user.id,
          account_id: account.id,
          provider_message_id: message.id,
          provider_thread_id: message.threadId ?? null,
          from_address: parseAddress(header(message, "From")),
          to_addresses: header(message, "To").split(",").filter(Boolean).map(parseAddress),
          cc_addresses: header(message, "Cc").split(",").filter(Boolean).map(parseAddress),
          subject: header(message, "Subject") || "(no subject)",
          snippet: message.snippet ?? "",
          received_at: date,
          is_read: !labels.includes("UNREAD"),
          is_starred: labels.includes("STARRED"),
          folder_ids: labels,
          labels,
        };
      }));
      normalized.push(...batch.filter((item): item is NonNullable<typeof item> => item !== null));
    }

    if (normalized.length) {
      const { error } = await admin.from("email_messages").upsert(normalized, { onConflict: "account_id,provider_message_id" });
      if (error) throw new Error("Could not persist synchronized Gmail messages.");
    }

    const syncedAt = new Date().toISOString();
    await admin.from("email_accounts").update({ last_synced_at: syncedAt, connection_status: "connected" }).eq("id", account.id).eq("user_id", user.id);
    await admin.from("email_sync_state").upsert({
      account_id: account.id,
      user_id: user.id,
      sync_cursor: list.nextPageToken ?? null,
      sync_status: "healthy",
      last_attempt_at: syncedAt,
      last_success_at: syncedAt,
      last_error_code: null,
    }, { onConflict: "account_id" });

    return NextResponse.json({ ok: true, account: account.email_address, synced: normalized.length });
  } catch {
    await admin.from("email_sync_state").upsert({
      account_id: account.id,
      user_id: user.id,
      sync_status: "error",
      last_attempt_at: new Date().toISOString(),
      last_error_code: "GMAIL_SYNC_FAILED",
    }, { onConflict: "account_id" });
    return NextResponse.json({ error: "Gmail sync failed. Reconnect the account if the problem continues." }, { status: 502 });
  }
}
