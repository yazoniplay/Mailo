import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const GMAIL_MODIFY_SCOPE = "https://www.googleapis.com/auth/gmail.modify";
const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ connected: false, messages: [] }, { status: 401 });

  const admin = createAdminClient();
  const { data: account } = await admin.from("email_accounts")
    .select("id,email_address,connection_status,last_synced_at,granted_scopes")
    .eq("user_id", user.id).eq("provider_id", "gmail")
    .order("created_at", { ascending: false }).limit(1).maybeSingle();

  if (!account || account.connection_status === "disconnected") {
    return NextResponse.json({ connected: false, messages: [] });
  }

  const { data: preferences } = await admin.from("user_preferences").select("ai_processing_enabled").eq("user_id", user.id).maybeSingle();

  const { data: messages, error } = await admin.from("email_messages")
    .select("provider_message_id,from_address,subject,snippet,received_at,is_read,is_starred,labels,ai_priority,ai_reply_needed,ai_action_needed,ai_triage_summary,ai_triaged_at")
    .eq("user_id", user.id).eq("account_id", account.id)
    .order("received_at", { ascending: false }).limit(50);

  if (error) return NextResponse.json({ error: "Could not load inbox." }, { status: 500 });
  return NextResponse.json({
    connected: account.connection_status === "connected",
    accountId: account.id,
    account: account.email_address,
    connectionStatus: account.connection_status,
    canWrite: account.granted_scopes.includes(GMAIL_MODIFY_SCOPE) && account.granted_scopes.includes(GMAIL_SEND_SCOPE),
    aiProcessingEnabled: Boolean(preferences?.ai_processing_enabled),
    lastSyncedAt: account.last_synced_at,
    messages: messages ?? [],
  });
}
