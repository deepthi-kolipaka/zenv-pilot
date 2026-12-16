import { pgTable, uuid, text, varchar, timestamp, uniqueIndex, index } from "drizzle-orm/pg-core";
import { students } from "./auth";
import { testimonialSubmissions } from "./testimonials";

// Feed publication is deliberately independent of testimonial review status.
export const communityPosts = pgTable("community_posts", {
  id: uuid("id").defaultRandom().primaryKey(),
  testimonialId: uuid("testimonial_id").unique().references(() => testimonialSubmissions.id, { onDelete: "cascade" }),
  studentId: uuid("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  experience: text("experience").notNull(),
  videoUrl: varchar("video_url", { length: 2000 }),
  consentText: text("consent_text").notNull(),
  consentVersion: varchar("consent_version", { length: 40 }).notNull(),
  consentAt: timestamp("consent_at", { withTimezone: true }).notNull(),
  consentWithdrawnAt: timestamp("consent_withdrawn_at", { withTimezone: true }),
  publicationStatus: varchar("publication_status", { length: 20 }).default("published").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [index("community_posts_visible_idx").on(table.publicationStatus, table.consentWithdrawnAt)]);

export const communityLikes = pgTable("community_likes", {
  id: uuid("id").defaultRandom().primaryKey(),
  postId: uuid("post_id").notNull().references(() => communityPosts.id, { onDelete: "cascade" }),
  studentId: uuid("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [uniqueIndex("community_likes_post_student_unique").on(table.postId, table.studentId)]);

export const communityComments = pgTable("community_comments", {
  id: uuid("id").defaultRandom().primaryKey(),
  postId: uuid("post_id").notNull().references(() => communityPosts.id, { onDelete: "cascade" }),
  studentId: uuid("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  body: varchar("body", { length: 2000 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [index("community_comments_post_created_idx").on(table.postId, table.createdAt)]);
