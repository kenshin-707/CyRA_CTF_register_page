-- ============================================================================
-- CyRA CTF 1.0 — Private Storage Buckets and Signed-URL Access Policies
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'college-ids',
    'college-ids',
    false,
    5242880, -- 5 MB
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'payment-screenshots',
    'payment-screenshots',
    false,
    5242880, -- 5 MB
    ARRAY['image/jpeg', 'image/png', 'application/pdf']
  )
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Allow registration uploads into scoped UUID paths without allowing listing or reading
DROP POLICY IF EXISTS "Allow anonymous upload of college IDs during registration" ON storage.objects;
CREATE POLICY "Allow anonymous upload of college IDs during registration"
  ON storage.objects FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    bucket_id = 'college-ids'
    AND name LIKE 'registrations/%'
  );

DROP POLICY IF EXISTS "Allow anonymous upload of payment screenshots during registration" ON storage.objects;
CREATE POLICY "Allow anonymous upload of payment screenshots during registration"
  ON storage.objects FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    bucket_id = 'payment-screenshots'
    AND name LIKE 'registrations/%'
  );

-- Restrict SELECT (and thus signed URL generation & listing) strictly to verified active admins
DROP POLICY IF EXISTS "Only admins can read registration documents" ON storage.objects;
CREATE POLICY "Only admins can read registration documents"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id IN ('college-ids', 'payment-screenshots')
    AND public.is_admin()
  );

DROP POLICY IF EXISTS "Only admins can delete registration documents" ON storage.objects;
CREATE POLICY "Only admins can delete registration documents"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id IN ('college-ids', 'payment-screenshots')
    AND public.is_admin()
  );
