CREATE TABLE "campus_ambassador_applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"motivation" text NOT NULL,
	"promotion_plan" text NOT NULL,
	"organized_events" boolean NOT NULL,
	"linkedin_url" varchar(500),
	"agreement_accepted" boolean NOT NULL,
	"agreement_accepted_at" timestamp with time zone NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"admin_note" varchar(1000),
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campus_ambassador_applications_student_id_unique" UNIQUE("student_id")
);
--> statement-breakpoint
ALTER TABLE "campus_ambassador_applications" ADD CONSTRAINT "campus_ambassador_applications_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "campus_ambassador_applications_status_idx" ON "campus_ambassador_applications" USING btree ("status");
