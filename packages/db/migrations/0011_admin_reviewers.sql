ALTER TABLE "testimonial_submissions"
  ADD COLUMN IF NOT EXISTS "reviewed_by_admin_id" uuid;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'testimonial_submissions_reviewed_by_admin_id_admins_id_fk'
      AND conrelid = 'public.testimonial_submissions'::regclass
  ) THEN
    ALTER TABLE "testimonial_submissions"
      ADD CONSTRAINT "testimonial_submissions_reviewed_by_admin_id_admins_id_fk"
      FOREIGN KEY ("reviewed_by_admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;
  END IF;
END $$;
--> statement-breakpoint
ALTER TABLE "linkedin_submissions"
  ADD COLUMN IF NOT EXISTS "reviewed_by_admin_id" uuid;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'linkedin_submissions_reviewed_by_admin_id_admins_id_fk'
      AND conrelid = 'public.linkedin_submissions'::regclass
  ) THEN
    ALTER TABLE "linkedin_submissions"
      ADD CONSTRAINT "linkedin_submissions_reviewed_by_admin_id_admins_id_fk"
      FOREIGN KEY ("reviewed_by_admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;
  END IF;
END $$;
