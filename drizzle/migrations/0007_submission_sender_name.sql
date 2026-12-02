-- Show managers by name (not only email) in Marketing Review.
ALTER TABLE public.marketing_submissions ADD COLUMN IF NOT EXISTS sender_name text NOT NULL DEFAULT '';
-- Backfill existing submissions from each submitter's account profile, and fill in
-- missing emails for older submissions that were saved before emails were recorded.
UPDATE public.marketing_submissions s
SET sender_name = COALESCE(NULLIF(s.sender_name, ''), u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', ''),
    sender_email = COALESCE(NULLIF(s.sender_email, ''), u.email, '')
FROM auth.users u
WHERE u.id = s.submitted_by;
