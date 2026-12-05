import "server-only";

import type { createAdminClient } from "@/lib/supabase/admin";
import { getGoogleAccessToken, GoogleReauthorizationRequired } from "@/lib/email/google-token";
import { fetchWithProviderRetry } from "@/lib/email/provider-fetch.mjs";
import { fetchIndependently } from "@/lib/email/fetch-independently.mjs";
import { persistGmailSyncState } from "@/lib/email/persist-gmail-sync-state.mjs";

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
      : "Google did not provide an error description.";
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
  const failedMessageIds: string[] = [];
  for (let offset = 0; offset < ids.length; offset += 5) {
    const batchResults = await fetchIndependently(ids.slice(offset, offset + 5), async ({ id }) => {
      const response = await fetchWithProviderRetry("https://gmail.googleapis.com/gmail/v1/users/me/messages/" + encodeURIComponent(id) + "?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Subject&metadataHeaders=Date", {
        headers: { authorization: "Bearer " + accessToken },
        cache: "no-store",
      });
      if (!response.ok) {
        if (response.status === 401) {
          await admin.from("email_accounts").update({ connection_status: "reauthorization_required" }).eq("id", accountId).eq("user_id", userId);
          throw new GoogleReauthorizationRequired();
        }
        throw new Error("Gmail message fetch failed (HTTP " + response.status + ") after provider retries.");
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
    }, ({ id }, error) => {
      if (error instanceof GoogleReauthorizationRequired) throw error;
      failedMessageIds.push(id);
      console.warn("[gmail-sync] message fetch failed after isolated retries", {
        accountId,
        providerMessageId: id,
        error: error instanceof Error ? error.message : "Unknown provider error",
      });
    });
    for (const result of batchResults) {
      if (result.ok) normalized.push(result.value);
    }
  }

  if (normalized.length) {
    const { error } = await admin.from("email_messages").upsert(normalized, { onConflict: "account_id,provider_message_id" });
    if (error) throw new Error("Could not persist synchronized Gmail messages.");
  }

  const syncedAt = new Date().toISOString();
  const state = await persistGmailSyncState({
    accountId,
    userId,
    syncedAt,
    cursor: list.nextPageToken ?? null,
    failedCount: failedMessageIds.length,
    updateAccount: async (payload) => await admin.from("email_accounts").update(payload)
      .eq("id", accountId).eq("user_id", userId),
    upsertSyncState: async (payload) => await admin.from("email_sync_state").upsert(payload, { onConflict: "account_id" }),
  });

  return {
    account: account.email_address,
    synced: normalized.length,
    failed: failedMessageIds.length,
    failedMessageIds,
    syncStatus: state.syncStatus,
    syncedAt,
  };
}
