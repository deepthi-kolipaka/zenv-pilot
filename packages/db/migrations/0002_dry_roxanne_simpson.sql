CREATE TABLE "linkedin_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"post_url" varchar(1000) NOT NULL,
	"description" varchar(500),
	"consent_given" boolean NOT NULL,
	"consent_at" timestamp with time zone NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"admin_note" varchar(1000),
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "linkedin_submissions" ADD CONSTRAINT "linkedin_submissions_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "linkedin_submissions_student_id_idx" ON "linkedin_submissions" USING btree ("student_id");--> statement-breakpoint
CREATE INDEX "linkedin_submissions_status_idx" ON "linkedin_submissions" USING btree ("status");