CREATE TABLE "testimonial_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"experience" text NOT NULL,
	"video_url" varchar(2000) NOT NULL,
	"consent_given" boolean NOT NULL,
	"consent_at" timestamp with time zone NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"admin_note" varchar(1000),
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "testimonial_submissions" ADD CONSTRAINT "testimonial_submissions_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "testimonial_submissions_student_id_idx" ON "testimonial_submissions" USING btree ("student_id");--> statement-breakpoint
CREATE INDEX "testimonial_submissions_status_idx" ON "testimonial_submissions" USING btree ("status");