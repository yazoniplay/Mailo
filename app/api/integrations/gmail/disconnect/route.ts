import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptProviderToken } from "@/lib/email/token-crypto";

type CredentialRow = {
  encrypted_access_token: string | null;
  encrypted_refresh_token: string | null;
  encryption_key_version: number;
};

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const body = await request.json().catch(() => ({})) as { accountId?: string };
  if (!body.accountId) return NextResponse.json({ error: "Choose an account to disconnect." }, { status: 400 });

  const admin = createAdminClient();
  const { data: account } = await admin.from("email_accounts").select("id,provider_id")
    .eq("id", body.accountId).eq("user_id", user.id).maybeSingle();
  if (!account) return NextResponse.json({ error: "Provider account not found." }, { status: 404 });

  let revoked = false;
  if (account.provider_id === "gmail") {
    const { data } = await admin.rpc("mailo_read_provider_credentials", { p_account_id: account.id });
    const credentials = (Array.isArray(data) ? data[0] : data) as CredentialRow | null;
    const token = credentials?.encrypted_refresh_token
      ? decryptProviderToken(credentials.encrypted_refresh_token, credentials.encryption_key_version)
      : credentials?.encrypted_access_token
        ? decryptProviderToken(credentials.encrypted_access_token, credentials.encryption_key_version)
        : null;
    if (token) {
      try {
        const response = await fetch("https://oauth2.googleapis.com/revoke", {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token }),
          cache: "no-store",
        });
        revoked = response.ok;
      } catch { /* Local disconnect must still complete if provider revocation is unavailable. */ }
    }
  }

  const { error } = await admin.from("email_accounts").delete().eq("id", account.id).eq("user_id", user.id);
  if (error) return NextResponse.json({ error: "Could not remove this provider connection." }, { status: 500 });
  return NextResponse.json({ ok: true, revoked });
}
