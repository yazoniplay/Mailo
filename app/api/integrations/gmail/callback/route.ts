import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { encryptProviderToken } from "@/lib/email/token-crypto";
import { getGoogleCallbackUrl, getGoogleOAuthConfig } from "@/lib/email/google-oauth";

type GoogleTokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  token_type: string;
  scope?: string;
};

function finish(request: NextRequest, status: string) {
  const response = NextResponse.redirect(new URL(`/inbox?gmail=${status}`, request.url));
  response.cookies.set("mailo_google_oauth_state", "", { path: "/api/integrations/gmail/callback", maxAge: 0 });
  response.cookies.set("mailo_google_oauth_verifier", "", { path: "/api/integrations/gmail/callback", maxAge: 0 });
  return response;
}

export async function GET(request: NextRequest) {
  const state = request.nextUrl.searchParams.get("state");
  const code = request.nextUrl.searchParams.get("code");
  const savedState = request.cookies.get("mailo_google_oauth_state")?.value;
  const verifier = request.cookies.get("mailo_google_oauth_verifier")?.value;
  if (!state || !savedState || state !== savedState || !code || !verifier) return finish(request, "oauth-error");

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login?error=session_expired", request.url));

  try {
    const { clientId, clientSecret } = getGoogleOAuthConfig();
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: getGoogleCallbackUrl(request.nextUrl.origin),
        grant_type: "authorization_code",
        code_verifier: verifier,
      }),
      cache: "no-store",
    });
    if (!tokenResponse.ok) return finish(request, "oauth-error");
    const tokens = await tokenResponse.json() as GoogleTokenResponse;
    if (!tokens.access_token) return finish(request, "oauth-error");

    const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { authorization: `Bearer ${tokens.access_token}` },
      cache: "no-store",
    });
    if (!profileResponse.ok) return finish(request, "oauth-error");
    const profile = await profileResponse.json() as { sub?: string; email?: string; name?: string };
    if (!profile.sub || !profile.email) return finish(request, "oauth-error");

    const encryptedAccessToken = encryptProviderToken(tokens.access_token);
    const encryptedRefreshToken = tokens.refresh_token ? encryptProviderToken(tokens.refresh_token) : null;
    const admin = createAdminClient();
    const { data: account, error: accountError } = await admin
      .from("email_accounts")
      .upsert({
        user_id: user.id,
        provider_id: "gmail",
        external_account_id: profile.sub,
        email_address: profile.email,
        display_name: profile.name ?? null,
        connection_status: "connected",
        granted_scopes: (tokens.scope ?? "").split(" ").filter(Boolean),
      }, { onConflict: "user_id,provider_id,external_account_id" })
      .select("id")
      .single();
    if (accountError || !account) return finish(request, "oauth-error");

    const { error: credentialError } = await admin.rpc("mailo_store_provider_credentials", {
      p_account_id: account.id,
      p_user_id: user.id,
      p_provider_id: "gmail",
      p_encrypted_access_token: encryptedAccessToken,
      p_encrypted_refresh_token: encryptedRefreshToken,
      p_access_token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
      p_encryption_key_version: 1,
    });
    if (credentialError) return finish(request, "oauth-error");

    return finish(request, "connected");
  } catch {
    return finish(request, "oauth-error");
  }
}
