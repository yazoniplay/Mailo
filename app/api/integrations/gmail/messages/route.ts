import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ connected: false, messages: [] }, { status: 401 });

  const admin = createAdminClient();
  const { data: account } = await admin
    .from("email_accounts")
    .select("id,email_address,connection_status,last_synced_at")
    .eq("user_id", user.id)
    .eq("provider_id", "gmail")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!account) return NextResponse.json({ connected: false, messages: [] });

  const { data: messages, error } = await admin
    .from("email_messages")
    .select("provider_message_id,from_address,subject,snippet,received_at,is_read,is_starred,labels")
    .eq("user_id", user.id)
    .eq("account_id", account.id)
    .order("received_at", { ascending: false })
    .limit(50);

  if (error) return NextResponse.json({ error: "Could not load inbox." }, { status: 500 });
  return NextResponse.json({
    connected: account.connection_status === "connected",
    account: account.email_address,
    lastSyncedAt: account.last_synced_at,
    messages: messages ?? [],
  });
}
