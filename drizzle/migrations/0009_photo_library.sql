-- Photo Library: stock photos and McCoy's own photos the AI can choose for designs.
CREATE TABLE public.photo_library (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 category text NOT NULL DEFAULT 'stock' CHECK (category IN ('stock','mccoys')),
 file_path text NOT NULL,
 file_name text NOT NULL,
 width integer NOT NULL DEFAULT 0,
 height integer NOT NULL DEFAULT 0,
 description text NOT NULL DEFAULT '',
 tags text[] NOT NULL DEFAULT '{}',
 uploaded_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.photo_library TO authenticated;
GRANT ALL ON public.photo_library TO service_role;
ALTER TABLE public.photo_library ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed in users read photos" ON public.photo_library FOR SELECT TO authenticated USING (true);
-- TODO(roles): restrict adding/editing/removing photos to the marketing team once roles exist.
CREATE POLICY "Signed in users add photos" ON public.photo_library FOR INSERT TO authenticated WITH CHECK (uploaded_by = auth.uid());
CREATE POLICY "Signed in users edit photos" ON public.photo_library FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Signed in users remove photos" ON public.photo_library FOR DELETE TO authenticated USING (true);
CREATE POLICY "Read photo library files" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'flyers' AND name LIKE 'photo-library/%');
CREATE POLICY "Upload photo library files" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'flyers' AND name LIKE 'photo-library/%');
CREATE POLICY "Remove photo library files" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'flyers' AND name LIKE 'photo-library/%');
