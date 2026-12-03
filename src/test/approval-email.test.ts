import { describe, expect, it } from 'vitest';
import { approvalEmail } from '@/lib/approval-email';
import { buildMime } from '@/lib/gmail.server';

const email = approvalEmail({ to: 'manager@example.com', managerName: 'Pat', designTitle: 'Spring Fence <Sale>', versionNumber: 2, inboxUrl: 'https://example.test/studio/inbox', notes: '' });

describe('Approval email', () => {
  it('links to the Approved Inbox and names the design', () => {
    expect(email.subject).toBe('Approved: Spring Fence <Sale> (v2)');
    expect(email.html).toContain('href="https://example.test/studio/inbox"');
    expect(email.html).toContain('Spring Fence &lt;Sale&gt;'); // escaped
    expect(email.text).toContain('https://example.test/studio/inbox');
    expect(email.text).toContain('PDF');
  });
  it('builds a MIME message with encoded headers and no header injection', () => {
    const mime = buildMime('studio@gmail.com', "McCoy's Brand Studio", { ...email, subject: 'Approved: Café ® \r\nBcc: evil@example.com' });
    expect(mime).toContain('From: McCoy\'s Brand Studio <studio@gmail.com>');
    expect(mime).toContain('To: manager@example.com');
    expect(mime).toMatch(/Subject: =\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=\r\n/);
    expect(mime).not.toMatch(/^Bcc:/m);
  });
});
