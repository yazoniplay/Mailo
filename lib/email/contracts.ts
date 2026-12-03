/** Provider-neutral contracts. Keep provider tokens out of client code. */

export type EmailProviderId = 'gmail' | 'outlook' | 'yahoo' | 'icloud' | 'proton' | 'fastmail' | 'imap';
export type EmailAction = 'archive' | 'trash' | 'mark-read' | 'mark-unread' | 'star' | 'unstar';

export interface EmailAddress { name?: string; address: string; }

export interface NormalizedEmail {
  providerMessageId: string;
  providerThreadId?: string;
  accountId: string;
  from: EmailAddress;
  to: EmailAddress[];
  cc?: EmailAddress[];
  subject: string;
  snippet: string;
  receivedAt: string;
  isRead: boolean;
  isStarred: boolean;
  folderIds: string[];
  labels: string[];
}

export interface MessagePage { messages: NormalizedEmail[]; nextCursor?: string; }

export interface ProviderCapabilities {
  read: boolean; search: boolean; send: boolean; drafts: boolean;
  archive: boolean; trash: boolean; labels: boolean; realtimeSync: boolean;
}

/** Server-only adapter contract. Implementations must never expose tokens to Client Components. */
export interface EmailProviderAdapter {
  readonly providerId: EmailProviderId;
  listMessages(input: { accountId: string; cursor?: string; limit: number }): Promise<MessagePage>;
  getMessage(input: { accountId: string; providerMessageId: string }): Promise<NormalizedEmail>;
  performAction(input: { accountId: string; providerMessageIds: string[]; action: EmailAction }): Promise<void>;
}