import { pgTable, uuid, varchar, timestamp, integer, boolean, uniqueIndex, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const ambassadorCycles = pgTable("ambassador_cycles", {
  id: uuid("id").defaultRandom().primaryKey(),
  season: varchar("season", { length: 10 }).notNull(),
  year: integer("year").notNull(),
  opensAt: timestamp("opens_at", { withTimezone: true }).notNull(),
  closesAt: timestamp("closes_at", { withTimezone: true }).notNull(),
  recruitmentVisible: boolean("recruitment_visible").default(true).notNull(),
  showcaseVisible: boolean("showcase_visible").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [uniqueIndex("ambassador_cycles_season_year_unique").on(table.season, table.year), check("ambassador_cycles_season_check", sql`${table.season} in ('Spring', 'Summer', 'Fall')`), check("ambassador_cycles_dates_check", sql`${table.closesAt} > ${table.opensAt}`)]);

export const ambassadorCollegeCapacity = pgTable("ambassador_college_capacity", {
  id: uuid("id").defaultRandom().primaryKey(),
  cycleId: uuid("cycle_id").notNull().references(() => ambassadorCycles.id, { onDelete: "cascade" }),
  collegeKey: varchar("college_key", { length: 250 }).notNull(),
  collegeName: varchar("college_name", { length: 250 }).notNull(),
  totalStudentStrength: integer("total_student_strength").notNull(),
  capacity: integer("capacity").notNull(),
  reservedCount: integer("reserved_count").default(0).notNull(),
}, (table) => [uniqueIndex("ambassador_college_capacity_cycle_college_unique").on(table.cycleId, table.collegeKey), check("ambassador_college_strength_positive", sql`${table.totalStudentStrength} > 0`), check("ambassador_college_capacity_positive", sql`${table.capacity} > 0`), check("ambassador_college_capacity_reserved_check", sql`${table.reservedCount} >= 0 AND ${table.reservedCount} <= ${table.capacity}`)]);
