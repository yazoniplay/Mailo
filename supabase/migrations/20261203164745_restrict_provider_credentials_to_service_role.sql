-- Explicitly document that only trusted service-role operations may access credentials.
create policy "service_role_only_provider_credentials"
on private.email_provider_credentials
for all
to service_role
using (true)
with check (true);
