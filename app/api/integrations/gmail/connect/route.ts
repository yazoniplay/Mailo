import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createOAuthProof, getGoogleCallbackUrl, getGoogleOAuthConfig, GMAIL_MODIFY_SCOPE, GMAIL_SEND_SCOPE } from "@/lib/email/google-oauth";

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", request.url));

  let config: ReturnType<typeof getGoogleOAuthConfig>;
  try {
    config = getGoogleOAuthConfig();
  } catch {
    return NextResponse.redirect(new URL("/?gmail=not-configured", request.url));
  }

  const proof = createOAuthProof();
  const authorize = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorize.searchParams.set("client_id", config.clientId);
  authorize.searchParams.set("redirect_uri", getGoogleCallbackUrl(request.nextUrl.origin));
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("scope", `openid email profile ${GMAIL_MODIFY_SCOPE} ${GMAIL_SEND_SCOPE}`);
  authorize.searchParams.set("access_type", "offline");
  authorize.searchParams.set("prompt", "consent");
  authorize.searchParams.set("include_granted_scopes", "true");
  authorize.searchParams.set("state", proof.state);
  authorize.searchParams.set("code_challenge", proof.challenge);
  authorize.searchParams.set("code_challenge_method", "S256");

  const response = NextResponse.redirect(authorize);
  const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/api/integrations/gmail/callback",
    maxAge: 600,
  };
  response.cookies.set("mailo_google_oauth_state", proof.state, cookieOptions);
  response.cookies.set("mailo_google_oauth_verifier", proof.verifier, cookieOptions);
  return response;
}
