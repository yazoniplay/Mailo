import "server-only";

import type { createAdminClient } from "@/lib/supabase/admin";
import { getGoogleAccessToken, GoogleReauthorizationRequired } from "@/lib/email/google-token";
import { fetchWithProviderRetry } from "@/lib/email/provider-fetch.mjs";
import { processGmailBatch } from "@/lib/email/process-gmail-batch.mjs";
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

  const processed = await processGmailBatch({
    items: ids,
    loadDeadLetterIds: async (items) => {
      if (!items.length) return [];
      const { data, error } = await admin.from("email_sync_dead_letters")
        .select("provider_message_id")
        .eq("account_id", accountId)
        .eq("status", "dead_letter")
        .in("provider_message_id", items.map((item) => item.id));
      if (error) throw new Error("Could not load Gmail dead-letter records.");
      return (data ?? []).map((row) => row.provider_message_id);
    },
    fetchOne: async ({ id }) => {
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
    },
    recordFailure: async ({ id }, error) => {
      if (error instanceof GoogleReauthorizationRequired) throw error;
      const errorMessage = error instanceof Error ? error.message : "Unknown Gmail fetch failure";
      const { data, error: recordError } = await admin.rpc("record_email_sync_failure", {
        p_account_id: accountId,
        p_user_id: userId,
        p_provider_message_id: id,
        p_error_code: error instanceof Error && /404/.test(error.message) ? "MESSAGE_NOT_FOUND" : "MESSAGE_FETCH_FAILED",
        p_error_message: errorMessage.slice(0, 500),
        p_max_attempts: 3,
      });
      if (recordError) throw new Error("Could not persist Gmail dead-letter attempt.");
      const outcome = Array.isArray(data) ? data[0] : data;
      if (!outcome || !["retrying", "dead_letter"].includes(outcome.status)) {
        throw new Error("Gmail dead-letter recorder returned an invalid status.");
      }
      console.warn("[gmail-sync] message fetch failed", {
        accountId,
        providerMessageId: id,
        attempts: outcome.attempt_count,
        status: outcome.status,
        error: errorMessage,
      });
      return { status: outcome.status };
    },
    clearFailure: async ({ id }) => {
      const { error } = await admin.from("email_sync_dead_letters")
        .delete()
        .eq("account_id", accountId)
        .eq("provider_message_id", id)
        .eq("status", "retrying");
      if (error) throw new Error("Could not clear recovered Gmail fetch failure.");
    },
  });
  const normalized = processed.messages as Record<string, unknown>[];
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
    retryingCount: processed.retryingCount,
    deadLetterCount: processed.deadLetterCount,
    updateAccount: async (payload) => await admin.from("email_accounts").update(payload)
      .eq("id", accountId).eq("user_id", userId),
    upsertSyncState: async (payload) => await admin.from("email_sync_state").upsert(payload, { onConflict: "account_id" }),
  });

  return {
    account: account.email_address,
    synced: normalized.length,
    failed: processed.failedMessageIds.length,
    failedMessageIds: processed.failedMessageIds,
    deadLettered: processed.deadLetterCount,
    syncStatus: state.syncStatus,
    syncedAt,
  };
}
