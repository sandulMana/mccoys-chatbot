-- Shared Asset Library: common marketing materials every store manager can browse and download.
CREATE TABLE public.asset_library (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 title text NOT NULL,
 category text NOT NULL DEFAULT 'Other',
 file_path text NOT NULL,
 file_name text NOT NULL,
 content_type text NOT NULL,
 size_bytes bigint NOT NULL DEFAULT 0,
 uploaded_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,DELETE ON public.asset_library TO authenticated;
GRANT ALL ON public.asset_library TO service_role;
ALTER TABLE public.asset_library ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed in users read assets" ON public.asset_library FOR SELECT TO authenticated USING (true);
-- TODO(roles): restrict adding/removing assets to the marketing team once roles exist.
CREATE POLICY "Signed in users add assets" ON public.asset_library FOR INSERT TO authenticated WITH CHECK (uploaded_by = auth.uid());
CREATE POLICY "Signed in users remove assets" ON public.asset_library FOR DELETE TO authenticated USING (true);
CREATE POLICY "Read library files" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'flyers' AND name LIKE 'library/%');
CREATE POLICY "Upload library files" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'flyers' AND name LIKE 'library/%');
CREATE POLICY "Remove library files" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'flyers' AND name LIKE 'library/%');
