import React from 'react';
import { CheckCheck, FileEdit, Inbox, Mail, Send, ShieldAlert, Trash2 } from 'lucide-react';
import type { EmailFolder } from '../../types/crm';
import { UnifiedEmailWorkspace } from './UnifiedEmailWorkspace';

// Kept exported for backwards compatibility with any consumers
export const CANONICAL_EMAIL_FOLDERS: Array<{
  id: EmailFolder;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'inbox', label: 'Inbox', icon: Inbox },
  { id: 'sent', label: 'Sent', icon: Send },
  { id: 'drafts', label: 'Drafts', icon: FileEdit },
  { id: 'tracked', label: 'Tracked', icon: CheckCheck },
  { id: 'spam', label: 'Spam', icon: ShieldAlert },
  { id: 'trash', label: 'Trash', icon: Trash2 },
  { id: 'all', label: 'All Mail', icon: Mail },
];

export function EmailWorkspacePage() {
  return (
    <main className="workspace-main" tabIndex={0} aria-label="Email page">
      <section className="sheet flex-1" style={{ minWidth: 920 }} aria-label="Email workspace">
        <UnifiedEmailWorkspace mode="full" />
      </section>
    </main>
  );
}
