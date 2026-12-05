import "server-only";

import type { createAdminClient } from "@/lib/supabase/admin";
import { getGoogleAccessToken, GoogleReauthorizationRequired } from "@/lib/email/google-token";
import { fetchWithProviderRetry } from "@/lib/email/provider-fetch.mjs";

type AdminClient = ReturnType<typeof createAdminClient>;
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

export async function syncGmailAccount(admin: AdminClient, userId: string, accountId: string) {
  const { data: account, error: accountError } = await admin.from("email_accounts")
    .select("id,email_address,connection_status,granted_scopes")
    .eq("id", accountId).eq("user_id", userId).eq("provider_id", "gmail").maybeSingle();
  if (accountError || !account || account.connection_status === "disconnected") {
    throw new Error("Connected Gmail account not found.");
  }

  const accessToken = await getGoogleAccessToken(admin, userId, accountId);
  const listResponse = await fetchWithProviderRetry("https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=50&q=newer_than%3A30d", {
    headers: { authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!listResponse.ok) {
    const failure = await listResponse.json().catch(() => null) as {
      error?: { message?: string; status?: string; errors?: { reason?: string }[] };
    } | null;
    const googleError = failure?.error;
    const reason = googleError?.errors?.[0]?.reason ?? googleError?.status ?? "";
    const detail = typeof googleError?.message === "string"
      ? googleError.message.replace(/[\r\n\t]+/g, " ").slice(0, 220)
      : "Google did not provide an error description.";ion.";
    if (listResponse.status === 401) {
      await admin.from("email_accounts").update({ connection_status: "reauthorization_required" }).eq("id", accountId).eq("user_id", userId);
      throw new GoogleReauthorizationRequired();
    }
    if (listResponse.status === 403 && /insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(reason + " " + detail)) {
      throw new Error("Gmail access is missing the required permission. Reconnect Google and approve Mailo's Gmail access.");
    }
    throw new Error(`Gmail message listing failed (Google HTTP ${listResponse.status}${reason ? `, ${reason}` : ""}): ${detail}`);
  }
  const list = await listResponse.json() as GmailList;
  const ids = (list.messages ?? []).slice(0, 50);

  const normalized: Record<string, unknown>[] = [];
  for (let offset = 0; offset < ids.length; offset += 5) {
    const batch = await Promise.all(ids.slice(offset, offset + 5).map(async ({ id }) => {
      const response = await fetchWithProviderRetry(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Subject&metadataHeaders=Date`, {
        headers: { authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      });
      if (!response.ok) {
        if (response.status === 401) {
          await admin.from("email_accounts").update({ connection_status: "reauthorization_required" }).eq("id", accountId).eq("user_id", userId);
          throw new GoogleReauthorizationRequired();
        }
        throw new Error(`Gmail message fetch failed (HTTP ${response.status}) for a message in this sync batch.`);
      }
      const message = await response.json() as GmailMessage;
      const labels = message.labelIds ?? [];
      return {
        user_id: userId,
        account_id: accountId,
        provider_message_id: message.id,
        provider_thread_id: message.threadId ?? null,
        from_address: parseAddress(header(message, "From")),
        to_addresses: header(message, "To").split(",").filter(Boolean).map(parseAddress),
        cc_addresses: header(message, "Cc").split(",").filter(Boolean).map(parseAddress),
        subject: header(message, "Subject") || "(no subject)",
        snippet: message.snippet ?? "",
        received_at: message.internalDate ? new Date(Number(message.internalDate)).toISOString() : new Date().toISOString(),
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
  const { error: accountUpdateError } = await admin.from("email_accounts").update({ last_synced_at: syncedAt, connection_status: "connected" })
    .eq("id", accountId).eq("user_id", userId);
  if (accountUpdateError) throw new Error("Messages synced, but the account sync timestamp could not be saved.");
  const { error: syncStateError } = await admin.from("email_sync_state").upsert({
    account_id: accountId,
    user_id: userId,
    sync_cursor: list.nextPageToken ?? null,
    sync_status: "healthy",
    last_attempt_at: syncedAt,
    last_success_at: syncedAt,
    last_error_code: null,
  }, { onConflict: "account_id" });
  if (syncStateError) throw new Error("Messages synced, but the sync status could not be saved.");

  return { account: account.email_address, synced: normalized.length, syncedAt };
}
