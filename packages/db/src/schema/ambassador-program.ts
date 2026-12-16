import { pgTable, uuid, varchar, timestamp, boolean, uniqueIndex, text, index } from "drizzle-orm/pg-core";
import { students } from "./auth";
import { ambassadorCycles } from "./ambassador-cycles";
import { campusAmbassadorApplications } from "./campus-ambassador";

// New applications are scoped to a recruitment cycle. The legacy table and
// its one-application-per-student constraint remain intact for existing data.
export const ambassadorCycleApplications = pgTable("ambassador_cycle_applications", {
  id: uuid("id").defaultRandom().primaryKey(),
  studentId: uuid("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  cycleId: uuid("cycle_id").notNull().references(() => ambassadorCycles.id, { onDelete: "cascade" }),
  motivation: text("motivation").notNull(),
  promotionPlan: text("promotion_plan").notNull(),
  organizedEvents: boolean("organized_events").notNull(),
  linkedinUrl: varchar("linkedin_url", { length: 500 }),
  agreementAccepted: boolean("agreement_accepted").notNull(),
  agreementAcceptedAt: timestamp("agreement_accepted_at", { withTimezone: true }).notNull(),
  status: varchar("status", { length: 20 }).default("pending").notNull(),
  adminNote: varchar("admin_note", { length: 1000 }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [uniqueIndex("ambassador_cycle_applications_student_cycle_unique").on(table.studentId, table.cycleId), index("ambassador_cycle_applications_status_idx").on(table.status)]);

export const ambassadorProfiles = pgTable("ambassador_profiles", {
  id: uuid("id").defaultRandom().primaryKey(),
  applicationId: uuid("application_id").notNull().unique().references(() => campusAmbassadorApplications.id, { onDelete: "cascade" }),
  studentId: uuid("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  publicConsent: boolean("public_consent").default(false).notNull(),
  consentText: varchar("consent_text", { length: 1000 }),
  consentVersion: varchar("consent_version", { length: 40 }),
  consentAt: timestamp("consent_at", { withTimezone: true }),
  consentWithdrawnAt: timestamp("consent_withdrawn_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const ambassadorCycleProfiles = pgTable("ambassador_cycle_profiles", {
  id: uuid("id").defaultRandom().primaryKey(),
  applicationId: uuid("application_id").notNull().unique().references(() => ambassadorCycleApplications.id, { onDelete: "cascade" }),
  studentId: uuid("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  publicConsent: boolean("public_consent").default(false).notNull(),
  consentText: varchar("consent_text", { length: 1000 }),
  consentVersion: varchar("consent_version", { length: 40 }),
  consentAt: timestamp("consent_at", { withTimezone: true }),
  consentWithdrawnAt: timestamp("consent_withdrawn_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
