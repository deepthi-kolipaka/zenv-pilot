
ALTER TABLE "students" ADD COLUMN "country" varchar(100);
--> statement-breakpoint

ALTER TABLE "students" ADD COLUMN "state" varchar(150);
--> statement-breakpoint

ALTER TABLE "students" ADD COLUMN "college" varchar(250);
--> statement-breakpoint

ALTER TABLE "students" ADD COLUMN "branch" varchar(150);
--> statement-breakpoint

ALTER TABLE "students" ADD COLUMN "linkedin_url" varchar(500);
--> statement-breakpoint

ALTER TABLE "students" ADD COLUMN "profile_image_url" varchar(1000);
--> statement-breakpoint

ALTER TABLE "students" ADD COLUMN "referral_code" varchar(20);
--> statement-breakpoint

UPDATE "students"
SET "referral_code" = 'ZENV' || upper(
  substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)
)
WHERE "referral_code" IS NULL;
--> statement-breakpoint

ALTER TABLE "students"
ALTER COLUMN "referral_code" SET NOT NULL;
--> statement-breakpoint

ALTER TABLE "students"
ADD CONSTRAINT "students_referral_code_unique"
UNIQUE("referral_code");
