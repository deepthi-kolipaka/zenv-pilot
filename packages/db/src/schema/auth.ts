
import {
  pgTable,
  uuid,
  varchar,
  timestamp,
  integer,
  boolean,
  index,
} from "drizzle-orm/pg-core";

import type { AnyPgColumn } from "drizzle-orm/pg-core";

export const students = pgTable("students", {
  id: uuid("id").defaultRandom().primaryKey(),

  name: varchar("name", { length: 150 }).notNull(),

  email: varchar("email", { length: 255 })
    .notNull()
    .unique(),

  passwordHash: varchar("password_hash", { length: 255 }).notNull(),

  emailVerified: boolean("email_verified").default(false).notNull(),

  country: varchar("country", { length: 100 }),

  state: varchar("state", { length: 150 }),

  college: varchar("college", { length: 250 }),

  branch: varchar("branch", { length: 150 }),

  phone: varchar("phone", { length: 30 }),

  degree: varchar("degree", { length: 150 }),

  currentYear: integer("current_year"),

  courseDurationYears: integer("course_duration_years"),

  graduationYear: integer("graduation_year"),

  linkedinUrl: varchar("linkedin_url", { length: 500 }),

  githubUrl: varchar("github_url", { length: 500 }),

  skills: varchar("skills", { length: 1000 }),

  profileImageUrl: varchar("profile_image_url", { length: 1000 }),

  // Each student gets their own unique referral code
  referralCode: varchar("referral_code", { length: 20 })
    .notNull()
    .unique(),

  // Stores the ID of the student who referred this student
  referredByStudentId: uuid("referred_by_student_id").references(
    (): AnyPgColumn => students.id
  ),

  createdAt: timestamp("created_at", {
    withTimezone: true,
  }).defaultNow().notNull(),
}, (table) => [index("students_referred_by_student_id_idx").on(table.referredByStudentId)]);

export const emailOtps = pgTable("email_otps", {
  id: uuid("id").defaultRandom().primaryKey(),

  email: varchar("email", { length: 255 }).notNull().unique(),

  otpHash: varchar("otp_hash", { length: 255 }).notNull(),

  expiresAt: timestamp("expires_at", {
    withTimezone: true,
  }).notNull(),

  attempts: integer("attempts").default(0).notNull(),

  createdAt: timestamp("created_at", {
    withTimezone: true,
  }).defaultNow().notNull(),
});
