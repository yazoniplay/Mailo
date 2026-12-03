import type { EmailProviderId, ProviderCapabilities } from "./contracts";

export type ProviderConnectionMethod = 'oauth2' | 'imap-oauth2' | 'local-bridge' | 'manual-imap';
export type ProviderAvailability = 'planned' | 'in-development' | 'available' | 'requires-local-bridge';

export interface EmailProviderDefinition {
  id: EmailProviderId; name: string; description: string;
  connectionMethod: ProviderConnectionMethod;
  availability: ProviderAvailability;
  capabilities: ProviderCapabilities;
  note?: string;
}

/** Product-facing catalogue. Planned entries are not yet connectable. */
export const EMAIL_PROVIDERS = [
  { id: 'gmail', name: 'Gmail', description: 'Google accounts and Google Workspace mailboxes.', connectionMethod: 'oauth2', availability: 'in-development', capabilities: { read: true, search: true, send: true, drafts: true, archive: true, trash: true, labels: true, realtimeSync: true } },
  { id: 'outlook', name: 'Outlook', description: 'Outlook.com, Hotmail and Microsoft 365 mailboxes.', connectionMethod: 'oauth2', availability: 'planned', capabilities: { read: true, search: true, send: true, drafts: true, archive: true, trash: true, labels: true, realtimeSync: true } },
  { id: 'yahoo', name: 'Yahoo Mail', description: 'Yahoo mailboxes, subject to provider OAuth access approval.', connectionMethod: 'imap-oauth2', availability: 'planned', capabilities: { read: true, search: true, send: true, drafts: true, archive: true, trash: true, labels: false, realtimeSync: false }, note: 'Yahoo Mail access requires approved OAuth mail access; do not use basic password login.' },
  { id: 'icloud', name: 'iCloud Mail', description: 'Apple iCloud email accounts.', connectionMethod: 'manual-imap', availability: 'planned', capabilities: { read: true, search: true, send: true, drafts: true, archive: true, trash: true, labels: false, realtimeSync: false }, note: 'Verify Apple account-security and credential requirements before implementation.' },
  { id: 'proton', name: 'Proton Mail', description: 'Privacy-focused Proton Mail accounts.', connectionMethod: 'local-bridge', availability: 'requires-local-bridge', capabilities: { read: true, search: true, send: true, drafts: true, archive: true, trash: true, labels: false, realtimeSync: false }, note: 'Proton Bridge exposes local IMAP/SMTP; a hosted Mailo server cannot directly reach a user’s local Bridge.' },
  { id: 'fastmail', name: 'Fastmail', description: 'Fastmail accounts and custom domains.', connectionMethod: 'manual-imap', availability: 'planned', capabilities: { read: true, search: true, send: true, drafts: true, archive: true, trash: true, labels: false, realtimeSync: false }, note: 'Use provider-supported credentials; never collect a primary account password.' },
  { id: 'imap', name: 'Other email provider', description: 'Compatible IMAP/SMTP providers with supported authentication.', connectionMethod: 'manual-imap', availability: 'planned', capabilities: { read: true, search: true, send: true, drafts: true, archive: true, trash: true, labels: false, realtimeSync: false }, note: 'Detect server capabilities and supported authentication before enabling features.' }
] satisfies readonly EmailProviderDefinition[];

export function getEmailProvider(id: EmailProviderId) {
  return EMAIL_PROVIDERS.find((provider) => provider.id === id);
}