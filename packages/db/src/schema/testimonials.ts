import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  timestamp,
  index,
} from "drizzle-orm/pg-core";

import { students } from "./auth";
import { admins } from "./admins";

export const testimonialSubmissions = pgTable( 
  "testimonial_submissions",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),

    experience: text("experience").notNull(),

    videoUrl: varchar("video_url", { length: 2000 }).notNull(),

    consentGiven: boolean("consent_given").notNull(),
    consentImageUrl: varchar("consent_image_url", { length: 2000 }),
    consentAt: timestamp("consent_at", {
      withTimezone: true,
    }).notNull(),

    status: varchar("status", { length: 20 })
      .default("pending")
      .notNull(),

    adminNote: varchar("admin_note", { length: 1000 }),

    reviewedAt: timestamp("reviewed_at", {
      withTimezone: true,
    }),

    reviewedByStudentId: uuid("reviewed_by_student_id").references(() => students.id, { onDelete: "set null" }),

    reviewedByAdminId: uuid("reviewed_by_admin_id").references(() => admins.id, { onDelete: "set null" }),

    createdAt: timestamp("created_at", { 
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("testimonial_submissions_student_id_idx").on(table.studentId),
    index("testimonial_submissions_status_idx").on(table.status),
  ]
);
