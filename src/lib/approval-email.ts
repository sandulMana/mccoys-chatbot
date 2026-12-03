// The "your design was approved" email sent to the store manager who submitted it.
import type { Email } from "./gmail.server";

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function approvalEmail(p: { to: string; managerName: string; designTitle: string; versionNumber: number; inboxUrl: string; notes: string }): Email {
  const greeting = p.managerName.trim() ? `Hi ${p.managerName.trim()},` : "Hi,";
  const design = `${p.designTitle} (v${p.versionNumber})`;
  const notes = p.notes.trim();
  const html = `<div style="font-family:Helvetica,Arial,sans-serif;font-size:15px;color:#222;line-height:1.5">
  <p>${escapeHtml(greeting)}</p>
  <p>Good news: the Marketing team approved your design <strong>${escapeHtml(design)}</strong>.</p>
  ${notes ? `<p><strong>Note from Marketing:</strong> ${escapeHtml(notes)}</p>` : ""}
  <p>It's waiting in your Approved Inbox, where you can download it as a PDF ready to print.</p>
  <p><a href="${escapeHtml(p.inboxUrl)}" style="display:inline-block;background:#00583D;color:#FFE800;font-weight:bold;text-decoration:none;padding:12px 20px;border-radius:6px">Open my Approved Inbox</a></p>
  <p style="color:#666;font-size:13px">Approved designs stay in your inbox for 30 days. If the button doesn't work, copy this link into your browser:<br>${escapeHtml(p.inboxUrl)}</p>
  <p>McCoy's Brand Studio</p>
</div>`;
  const text = [
    greeting,
    "",
    `Good news: the Marketing team approved your design "${design}".`,
    ...(notes ? ["", `Note from Marketing: ${notes}`] : []),
    "",
    "It's waiting in your Approved Inbox, where you can download it as a PDF ready to print:",
    p.inboxUrl,
    "",
    "Approved designs stay in your inbox for 30 days.",
    "",
    "McCoy's Brand Studio",
  ].join("\n");
  return { to: p.to, subject: `Approved: ${design}`, html, text };
}
