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
import { ambassadorCycles } from "./ambassador-cycles";

export const campusAmbassadorApplications = pgTable(
  "campus_ambassador_applications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    studentId: uuid("student_id")
      .notNull()
      .unique()
      .references(() => students.id, { onDelete: "cascade" }),
    cycleId: uuid("cycle_id").references(() => ambassadorCycles.id, { onDelete: "set null" }),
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
  },
  (table) => [index("campus_ambassador_applications_status_idx").on(table.status)],
);
