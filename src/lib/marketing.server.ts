import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

export async function submitMarketingSnapshot(sb: SupabaseClient<Database>, input: {
  designId: string; versionId: string; userId: string; email: string; name: string; title: string;
  versionNumber: number; png: Uint8Array; checks: Database['public']['Tables']['marketing_submissions']['Insert']['checks']; neededBy: string; uses: string;
}) {
  const { data: existing, error: existingError } = await sb.from('marketing_submissions').select('id').eq('version_id', input.versionId).maybeSingle();
  if (existingError) throw new Error(existingError.message);
  if (existing) return existing.id;
  const id = crypto.randomUUID();
  const prefix = `marketing/${input.userId}/${id}`;
  const pngPath = `${prefix}/original.png`;
  const pngUpload = await sb.storage.from('flyers').upload(pngPath, input.png, { contentType: 'image/png' });
  if (pngUpload.error) throw new Error(pngUpload.error.message);
  // No PSD is stored: an uncompressed PSD of a full-size flyer is ~70 MB, which crashed the server
  // (502) and exceeds the storage upload limit. downloadMarketing builds the PSD from the PNG on request.
  const { error } = await sb.from('marketing_submissions').insert({
    id, design_id: input.designId, version_id: input.versionId, submitted_by: input.userId, sender_email: input.email, sender_name: input.name,
    title: input.title, version_number: input.versionNumber, png_path: pngPath, psd_path: null,
    checks: input.checks ?? [], needed_by: input.neededBy, uses: input.uses,
  });
  if (error) { await sb.storage.from('flyers').remove([pngPath]); throw new Error(error.message); }
  await sb.from('marketing_audit_events').insert({ submission_id: id, actor_id: input.userId, action: 'submitted' });
  return id;
}