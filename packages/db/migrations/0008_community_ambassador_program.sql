ALTER TABLE "students" ADD COLUMN "course_duration_years" integer;
ALTER TABLE "campus_ambassador_applications" ADD COLUMN "cycle_id" uuid;

CREATE TABLE "community_posts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "testimonial_id" uuid UNIQUE REFERENCES "testimonial_submissions"("id") ON DELETE CASCADE,
  "student_id" uuid NOT NULL REFERENCES "students"("id") ON DELETE CASCADE,
  "experience" text NOT NULL,
  "video_url" varchar(2000),
  "consent_text" text NOT NULL,
  "consent_version" varchar(40) NOT NULL,
  "consent_at" timestamp with time zone NOT NULL,
  "consent_withdrawn_at" timestamp with time zone,
  "publication_status" varchar(20) DEFAULT 'published' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX "community_posts_visible_idx" ON "community_posts" ("publication_status", "consent_withdrawn_at");

CREATE TABLE "community_likes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "post_id" uuid NOT NULL REFERENCES "community_posts"("id") ON DELETE CASCADE,
  "student_id" uuid NOT NULL REFERENCES "students"("id") ON DELETE CASCADE,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX "community_likes_post_student_unique" ON "community_likes" ("post_id", "student_id");
CREATE TABLE "community_comments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "post_id" uuid NOT NULL REFERENCES "community_posts"("id") ON DELETE CASCADE,
  "student_id" uuid NOT NULL REFERENCES "students"("id") ON DELETE CASCADE,
  "body" varchar(2000) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX "community_comments_post_created_idx" ON "community_comments" ("post_id", "created_at");

CREATE TABLE "ambassador_cycles" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "season" varchar(10) NOT NULL,
  "year" integer NOT NULL,
  "opens_at" timestamp with time zone NOT NULL,
  "closes_at" timestamp with time zone NOT NULL,
  "recruitment_visible" boolean DEFAULT true NOT NULL,
  "showcase_visible" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ambassador_cycles_season_check" CHECK ("season" IN ('Spring', 'Summer', 'Fall')),
  CONSTRAINT "ambassador_cycles_dates_check" CHECK ("closes_at" > "opens_at")
);
CREATE UNIQUE INDEX "ambassador_cycles_season_year_unique" ON "ambassador_cycles" ("season", "year");
CREATE TABLE "ambassador_college_capacity" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "cycle_id" uuid NOT NULL REFERENCES "ambassador_cycles"("id") ON DELETE CASCADE,
  "college_key" varchar(250) NOT NULL,
  "college_name" varchar(250) NOT NULL,
  "total_student_strength" integer NOT NULL,
  "capacity" integer NOT NULL,
  "reserved_count" integer DEFAULT 0 NOT NULL,
  CONSTRAINT "ambassador_college_strength_positive" CHECK ("total_student_strength" > 0),
  CONSTRAINT "ambassador_college_capacity_positive" CHECK ("capacity" > 0),
  CONSTRAINT "ambassador_college_capacity_reserved_check" CHECK ("reserved_count" >= 0 AND "reserved_count" <= "capacity")
);
CREATE UNIQUE INDEX "ambassador_college_capacity_cycle_college_unique" ON "ambassador_college_capacity" ("cycle_id", "college_key");
ALTER TABLE "campus_ambassador_applications" ADD CONSTRAINT "campus_ambassador_applications_cycle_fk"
  FOREIGN KEY ("cycle_id") REFERENCES "ambassador_cycles"("id") ON DELETE SET NULL;

CREATE TABLE "ambassador_cycle_applications" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "student_id" uuid NOT NULL REFERENCES "students"("id") ON DELETE CASCADE,
  "cycle_id" uuid NOT NULL REFERENCES "ambassador_cycles"("id") ON DELETE CASCADE,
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
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX "ambassador_cycle_applications_student_cycle_unique" ON "ambassador_cycle_applications" ("student_id", "cycle_id");
CREATE INDEX "ambassador_cycle_applications_status_idx" ON "ambassador_cycle_applications" ("status");

CREATE TABLE "ambassador_cycle_profiles" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "application_id" uuid NOT NULL UNIQUE REFERENCES "ambassador_cycle_applications"("id") ON DELETE CASCADE,
  "student_id" uuid NOT NULL REFERENCES "students"("id") ON DELETE CASCADE,
  "public_consent" boolean DEFAULT false NOT NULL,
  "consent_text" varchar(1000),
  "consent_version" varchar(40),
  "consent_at" timestamp with time zone,
  "consent_withdrawn_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "ambassador_profiles" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "application_id" uuid NOT NULL UNIQUE REFERENCES "campus_ambassador_applications"("id") ON DELETE CASCADE,
  "student_id" uuid NOT NULL REFERENCES "students"("id") ON DELETE CASCADE,
  "public_consent" boolean DEFAULT false NOT NULL,
  "consent_text" varchar(1000),
  "consent_version" varchar(40),
  "consent_at" timestamp with time zone,
  "consent_withdrawn_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
