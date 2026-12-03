import "server-only";

import type { createAdminClient } from "@/lib/supabase/admin";
import { decryptProviderToken, encryptProviderToken } from "@/lib/email/token-crypto";
import { getGoogleOAuthConfig } from "@/lib/email/google-oauth";

type AdminClient = ReturnType<typeof createAdminClient>;
type CredentialRow = {
  user_id: string;
  provider_id: string;
  encrypted_access_token: string | null;
  encrypted_refresh_token: string | null;
  access_token_expires_at: string | null;
  encryption_key_version: number;
};

export class GoogleReauthorizationRequired extends Error {
  constructor() {
    super("Gmail needs to be reconnected to grant Mailo the permissions it needs.");
    this.name = "GoogleReauthorizationRequired";
  }
}

export async function getGoogleAccessToken(admin: AdminClient, userId: string, accountId: string) {
  const { data, error } = await admin.rpc("mailo_read_provider_credentials", { p_account_id: accountId });
  const credentials = (Array.isArray(data) ? data[0] : data) as CredentialRow | null;
  if (error || !credentials || credentials.user_id !== userId || credentials.provider_id !== "gmail") {
    throw new Error("Gmail credentials are unavailable.");
  }

  let accessToken = credentials.encrypted_access_token
    ? decryptProviderToken(credentials.encrypted_access_token, credentials.encryption_key_version)
    : "";
  const refreshToken = credentials.encrypted_refresh_token
    ? decryptProviderToken(credentials.encrypted_refresh_token, credentials.encryption_key_version)
    : "";
  const expiresAt = credentials.access_token_expires_at
    ? new Date(credentials.access_token_expires_at).getTime()
    : 0;

  if (!accessToken || expiresAt < Date.now() + 120_000) {
    if (!refreshToken) {
      await admin.from("email_accounts").update({ connection_status: "reauthorization_required" })
        .eq("id", accountId).eq("user_id", userId);
      throw new GoogleReauthorizationRequired();
    }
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
    if (!response.ok) {
      await admin.from("email_accounts").update({ connection_status: "reauthorization_required" })
        .eq("id", accountId).eq("user_id", userId);
      throw new GoogleReauthorizationRequired();
    }
    const refreshed = await response.json() as { access_token: string; expires_in: number };
    accessToken = refreshed.access_token;
    const { error: saveError } = await admin.rpc("mailo_store_provider_credentials", {
      p_account_id: accountId,
      p_user_id: userId,
      p_provider_id: "gmail",
      p_encrypted_access_token: encryptProviderToken(accessToken),
      p_encrypted_refresh_token: null,
      p_access_token_expires_at: new Date(Date.now() + refreshed.expires_in * 1000).toISOString(),
      p_encryption_key_version: 1,
    });
    if (saveError) throw new Error("Could not save refreshed Gmail credentials.");
  }

  return accessToken;
}
