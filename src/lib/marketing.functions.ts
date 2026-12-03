import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { getRequest } from '@tanstack/react-start/server';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { validateReviewFile } from './marketing-rules';
import { readDeliverable, formatById } from './deliverables';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

type UserClient = SupabaseClient<Database>;

/**
 * Service-role client, only when its key is configured (Lovable Cloud). It is a fallback for
 * legacy submissions whose files sit in the original owner's private folder.
 */
async function adminClientIfConfigured() {
  if (!process.env['SUPABASE_SERVICE_ROLE_KEY']) return null;
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  return supabaseAdmin;
}

/** Signed preview URL using the signed-in user's own access first (storage RLS), then the admin fallback. */
async function signedFlyerUrl(supabase: UserClient, path: string): Promise<string | null> {
  const own = await supabase.storage.from('flyers').createSignedUrl(path, 3600);
  if (own.data?.signedUrl) return own.data.signedUrl;
  const admin = await adminClientIfConfigured();
  if (!admin) return null;
  const { data } = await admin.storage.from('flyers').createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

/** Downloads a flyer file with the user's own access first, then the admin fallback. */
async function downloadFlyerFile(supabase: UserClient, path: string): Promise<Uint8Array> {
  const own = await supabase.storage.from('flyers').download(path);
  if (own.data) return new Uint8Array(await own.data.arrayBuffer());
  const admin = await adminClientIfConfigured();
  if (!admin) throw new Error(own.error?.message ?? 'File not found.');
  const file = await admin.storage.from('flyers').download(path);
  if (file.error) throw new Error(file.error.message);
  return new Uint8Array(await file.data.arrayBuffer());
}

export const listMarketing = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.from('marketing_submissions').select('*').order('submitted_at', { ascending: false });
  if (error) throw new Error(error.message);
  return Promise.all((data ?? []).map(async (row) => ({ ...row, url: await signedFlyerUrl(context.supabase, row.png_path) })));
});

export const getMarketingAudit = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: events, error } = await context.supabase.from('marketing_audit_events').select('*').eq('submission_id', data.id).order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return events ?? [];
  });

export const reviewMarketing = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: { ids: string[]; action: 'approved' | 'needs_changes' | 'delete'; notes?: string; categories?: string[] }) => z.object({ ids: z.array(z.string().uuid()).min(1).max(100), action: z.enum(['approved','needs_changes','delete']), notes: z.string().max(2000).default(''), categories: z.array(z.string().max(50)).max(6).default([]) }).parse(input))
  .handler(async ({ context, data }) => {
    const toEmail: Database['public']['Tables']['marketing_submissions']['Row'][] = [];
    for (const id of data.ids) {
      const { data: row, error } = await context.supabase.from('marketing_submissions').select('*').eq('id', id).single();
      if (error || !row) throw new Error('Submission not found.');
      if (data.action === 'delete') {
        const { purgeMarketingSubmission } = await import('./marketing-cleanup.server');
        await purgeMarketingSubmission(row.id);
      } else {
        if (row.status === 'approved') throw new Error('Approved designs are final. They can only be deleted.');
        const { error: updateError } = await context.supabase.from('marketing_submissions').update({ status: data.action, notes: data.notes, change_categories: data.categories, ...(data.action === 'approved' ? { manager_seen_at: null } : {}) }).eq('id', id);
        if (updateError) throw new Error(updateError.message);
        const { error: auditError } = await context.supabase.from('marketing_audit_events').insert({ submission_id: id, actor_id: context.userId, action: data.action, notes: [data.categories.join(', '), data.notes].filter(Boolean).join(' — ') });
        if (auditError) throw new Error(auditError.message);
        if (data.action === 'approved') toEmail.push(row);
      }
    }
    // Email each manager that their design was approved. A failed email never undoes the approval.
    let emailFailed = 0;
    const { gmailConfigured, sendGmail } = await import('./gmail.server');
    if (toEmail.length && gmailConfigured()) {
      const { approvalEmail } = await import('./approval-email');
      const inboxUrl = `${appOrigin()}/studio/inbox`;
      for (const row of toEmail) {
        try {
          await sendGmail(approvalEmail({ to: row.sender_email, managerName: row.sender_name, designTitle: row.title, versionNumber: row.version_number, inboxUrl, notes: data.notes }));
          await context.supabase.from('marketing_audit_events').insert({ submission_id: row.id, actor_id: context.userId, action: 'approval email sent', notes: row.sender_email });
        } catch (e) {
          emailFailed++;
          console.error('Approval email failed', row.id, e instanceof Error ? e.message : e);
        }
      }
    }
    return { ok: true, emailFailed };
  });

/** The site's own address for links in emails: APP_URL if set, else the address this request came to. */
function appOrigin() {
  const configured = process.env['APP_URL']?.replace(/\/+$/, '');
  if (configured) return configured;
  try { return new URL(getRequest().url).origin; } catch { return 'https://mccoyschatbot.lovable.app'; }
}

export const downloadMarketing = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string; kind: 'png' | 'psd' | 'pdf' }) => z.object({ id: z.string().uuid(), kind: z.enum(['png','psd','pdf']) }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: row, error } = await context.supabase.from('marketing_submissions').select('*').eq('id', data.id).single();
    if (error || !row) throw new Error('Submission not found.');
    const filename = `${row.title.replace(/[^a-z0-9-]/gi, '-')}-v${row.version_number}.${data.kind}`;
    if (data.kind === 'psd') {
      // Photoshop files are large, so the browser downloads them straight from storage through a
      // short-lived link instead of through this server. The PSD is built from the PNG the first
      // time and kept with the submission.
      let psdPath = row.psd_path;
      if (!psdPath) {
        const { pngToPsd } = await import('./psd.server');
        const psd = pngToPsd(await downloadFlyerFile(context.supabase, row.png_path));
        psdPath = `marketing/${context.userId}/${row.id}/${crypto.randomUUID()}.psd`;
        const { error: uploadError } = await context.supabase.storage.from('flyers').upload(psdPath, psd, { contentType: 'image/vnd.adobe.photoshop' });
        if (uploadError) throw new Error(`Couldn't prepare the Photoshop file: ${uploadError.message}`);
        // Remember it; if this fails the download still works and the file is rebuilt next time.
        await context.supabase.from('marketing_submissions').update({ psd_path: psdPath }).eq('id', row.id).eq('png_path', row.png_path);
      }
      const url = await signedDownloadUrl(context.supabase, psdPath, filename);
      if (!url) throw new Error("Couldn't create the Photoshop download link. Please try again.");
      return { base64: null, url, filename };
    }
    let bytes = await downloadFlyerFile(context.supabase, row.png_path);
    if (data.kind === 'pdf') { const { pngToPdf } = await import('./pdf.server'); bytes = await pngToPdf(bytes); }
    const { Buffer } = await import('node:buffer');
    return { base64: Buffer.from(bytes).toString('base64'), url: null, filename };
  });

/** A 10-minute link that downloads the file under `filename`, with the admin fallback for legacy files. */
async function signedDownloadUrl(supabase: UserClient, path: string, filename: string): Promise<string | null> {
  const own = await supabase.storage.from('flyers').createSignedUrl(path, 600, { download: filename });
  if (own.data?.signedUrl) return own.data.signedUrl;
  const admin = await adminClientIfConfigured();
  if (!admin) return null;
  const { data } = await admin.storage.from('flyers').createSignedUrl(path, 600, { download: filename });
  return data?.signedUrl ?? null;
}

export const uploadMarketingRevision = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: FormData) => { if (!(input instanceof FormData)) throw new Error('Select your files.'); return input; })
  .handler(async ({ context, data }) => {
    const id = z.string().uuid().parse(data.get('id'));
    const { data: row, error } = await context.supabase.from('marketing_submissions').select('*').eq('id', id).single();
    if (error || !row) throw new Error('Submission not found.');
    if (row.status === 'approved') throw new Error('Approved designs are final. They can only be deleted.');
    const pngFile = data.get('png');
    if (!(pngFile instanceof Blob)) throw new Error('Select a PNG or PDF file.');
    const pngBytes = new Uint8Array(await pngFile.arrayBuffer());
    validateReviewFile(pngBytes, 'png');
    // Keep the edited file at the deliverable's exact pixel size so PNG/PSD/PDF match the spec.
    let finalPng: Uint8Array = pngBytes;
    const { data: first } = await context.supabase.from('design_messages').select('content').eq('design_id', row.design_id).order('created_at').limit(1).maybeSingle();
    const request = readDeliverable(first?.content);
    if (request) {
      const format = formatById(request.formatId);
      const { decode } = await import('fast-png');
      const img = decode(pngBytes);
      if (img.width !== format.width || img.height !== format.height) {
        if (Math.abs(img.width / img.height - format.width / format.height) > 0.01) throw new Error(`${format.name} must be ${format.width} × ${format.height} px (${format.size}). Your file is ${img.width} × ${img.height} px.`);
        const { fitDeliverableImage } = await import('./deliverable-image.server');
        finalPng = fitDeliverableImage(pngBytes, format.width, format.height);
      }
    }
    // Only the PNG is stored; the PSD is built on request when downloaded (a stored full-size PSD is ~70 MB).
    const pngPath = `marketing/${context.userId}/${id}/${crypto.randomUUID()}.png`;
    const { error: uploadError } = await context.supabase.storage.from('flyers').upload(pngPath, finalPng, { contentType: 'image/png' });
    if (uploadError) throw new Error(uploadError.message);
    const { error: updateError } = await context.supabase.from('marketing_submissions').update({ png_path: pngPath, psd_path: null, version_number: row.version_number + 1, checks: [] }).eq('id', id);
    if (updateError) throw new Error(updateError.message);
    await context.supabase.from('marketing_audit_events').insert({ submission_id: id, actor_id: context.userId, action: 'edited version uploaded' });
    return { ok: true };
  });
/** Each manager's Approved Inbox: only designs they submitted themselves. */
export const listManagerInbox = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.from('marketing_submissions').select('*')
    .eq('status', 'approved').eq('submitted_by', context.userId).order('approved_at', { ascending: false });
  if (error) throw new Error(error.message);
  const items = await Promise.all((data ?? []).map(async (row) => ({ ...row, url: await signedFlyerUrl(context.supabase, row.png_path) })));
  return { items, unread: items.filter((row) => !row.manager_seen_at).length };
});

export const markInboxSeen = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: { ids: string[] }) => z.object({ ids: z.array(z.string().uuid()).min(1).max(100) }).parse(input))
  .handler(async ({ context, data }) => {
    // Only the submitting manager's own inbox items can be marked as seen.
    const { error } = await context.supabase.from('marketing_submissions').update({ manager_seen_at: new Date().toISOString() })
      .in('id', data.ids).eq('submitted_by', context.userId).is('manager_seen_at', null);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
