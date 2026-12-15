ALTER TABLE "public"."students"
ADD COLUMN IF NOT EXISTS "referred_by_student_id" uuid;
--> statement-breakpoint

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'students_referred_by_student_id_students_id_fk'
      AND conrelid = 'public.students'::regclass
  ) THEN
    ALTER TABLE "public"."students"
      ADD CONSTRAINT "students_referred_by_student_id_students_id_fk"
      FOREIGN KEY ("referred_by_student_id")
      REFERENCES "public"."students"("id")
      ON DELETE NO ACTION ON UPDATE NO ACTION;
  END IF;
END $$;
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "students_referred_by_student_id_idx"
ON "public"."students" USING btree ("referred_by_student_id");
