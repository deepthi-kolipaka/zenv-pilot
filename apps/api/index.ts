
import { config } from "dotenv";
import nodemailer from "nodemailer";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { OAuth2Client } from "google-auth-library";
import { and, count, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import {
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import { v2 as cloudinary } from "cloudinary";
import { alias } from "drizzle-orm/pg-core";

// Resolve the API environment file relative to this module, independent of cwd.
config({ path: fileURLToPath(new URL(".env", import.meta.url)) });

const { db } = await import("../../packages/db/src/index.ts");
const { emailOtps, students } = await import("../../packages/db/src/schema/auth.ts");
const { admins } = await import("../../packages/db/src/schema/admins.ts");
const { linkedinSubmissions } = await import("../../packages/db/src/schema/linkedin.ts");
const { testimonialSubmissions } = await import("../../packages/db/src/schema/testimonials.ts");
const { campusAmbassadorApplications } = await import("../../packages/db/src/schema/campus-ambassador.ts");
const { communityPosts, communityLikes, communityComments } = await import("../../packages/db/src/schema/community.ts");
const { ambassadorCycles, ambassadorCollegeCapacity } = await import("../../packages/db/src/schema/ambassador-cycles.ts");
const { ambassadorProfiles, ambassadorCycleApplications, ambassadorCycleProfiles } = await import("../../packages/db/src/schema/ambassador-program.ts");

const FEED_CONSENT_VERSION = "community-feed-v1";
const INITIAL_ADMIN_EMAIL = "deepthikolipakaaa@gmail.com";
const FEED_CONSENT_TEXT = "I give ZenV permission to publish this testimonial video and written experience in the student Community Feed. I can withdraw this permission at any time, which removes the content from the feed. This is optional.";
const WRITTEN_REVIEW_CONSENT_TEXT = "I give ZenV permission to publish this written review in the student Community Feed. I can withdraw this permission at any time, which removes the content from the feed. This is optional.";
const AMBASSADOR_PUBLIC_CONSENT_VERSION = "ambassador-profile-v1";
const AMBASSADOR_PUBLIC_CONSENT_TEXT = "I agree to display my name, college, branch and profile photo on the public Campus Ambassador showcase. I can withdraw consent at any time.";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

const app = new Hono();

// Used for existing Google Sign-in.
const googleClient = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID
);

const brevoSmtpConfigured =
  !!process.env.BREVO_SMTP_HOST &&
  !!process.env.BREVO_SMTP_PORT &&
  !!process.env.BREVO_SMTP_USER &&
  !!process.env.BREVO_SMTP_PASS &&
  !!process.env.GMAIL_FROM_EMAIL;
const smtpPort = Number(process.env.BREVO_SMTP_PORT);
const brevoSmtpTransport = brevoSmtpConfigured
  ? nodemailer.createTransport({
      host: process.env.BREVO_SMTP_HOST,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: {
        user: process.env.BREVO_SMTP_USER,
        pass: process.env.BREVO_SMTP_PASS,
      },
    })
  : null;
const emailDeliveryConfigured = brevoSmtpConfigured;

const otpSecret = process.env.OTP_HASH_SECRET;
const otpTtlMinutes = 10;
const maxOtpAttempts = 5;
const resendCooldownMs = 60_000;
const allowedOrigin = process.env.WEB_ORIGIN ?? "http://localhost:5173";
const maxProfilePhotoBytes = 5 * 1024 * 1024;

const allowedProfilePhotoTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const SESSION_DURATION = 7 * 24 * 60 * 60; // 7 days
const ADMIN_SESSION_COOKIE = "zenv_admin_session";

function createSessionToken(studentId: string): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is not configured.");

  const payload = Buffer.from(
    JSON.stringify({
      studentId,
      expiresAt: Math.floor(Date.now() / 1000) + SESSION_DURATION,
    })
  ).toString("base64url");

  const signature = createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");

  return `${payload}.${signature}`;
}

function setSessionCookie(c: any, studentId: string) {
  const token = createSessionToken(studentId);
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";

  c.header(
    "Set-Cookie",
    `zenv_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DURATION}${secure}`
  );
}

function getSessionStudentId(c: any): string | null {
  const secret = process.env.SESSION_SECRET;
  if (!secret) return null;

  const cookieHeader = c.req.header("Cookie") ?? "";
  const token = cookieHeader
    .split(";")
    .map((part: string) => part.trim())
    .find((part: string) => part.startsWith("zenv_session="))
    ?.slice("zenv_session=".length);

  if (!token) return null;

  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;

  const expectedSignature = createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");

  const actual = Buffer.from(signature);
  const expected = Buffer.from(expectedSignature);

  if (
    actual.length !== expected.length ||
    !timingSafeEqual(actual, expected)
  ) {
    return null;
  }

  try {
    const data = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    );

    if (
      typeof data.studentId !== "string" ||
      typeof data.expiresAt !== "number" ||
      data.expiresAt < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }

    return data.studentId;
  } catch {
    return null;
  }
}

function createAdminSessionToken(adminId: string): string {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("ADMIN_SESSION_SECRET must contain at least 32 characters.");
  const payload = Buffer.from(JSON.stringify({ adminId, expiresAt: Math.floor(Date.now() / 1000) + SESSION_DURATION })).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

function setAdminSessionCookie(c: any, adminId: string) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  c.header("Set-Cookie", `${ADMIN_SESSION_COOKIE}=${createAdminSessionToken(adminId)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DURATION}${secure}`);
}

function getSessionAdminId(c: any): string | null {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || secret.length < 32) return null;
  const token = (c.req.header("Cookie") ?? "").split(";").map((part: string) => part.trim()).find((part: string) => part.startsWith(`${ADMIN_SESSION_COOKIE}=`))?.slice(ADMIN_SESSION_COOKIE.length + 1);
  if (!token) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = Buffer.from(createHmac("sha256", secret).update(payload).digest("base64url"));
  const actual = Buffer.from(signature);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return typeof data.adminId === "string" && typeof data.expiresAt === "number" && data.expiresAt >= Math.floor(Date.now() / 1000) ? data.adminId : null;
  } catch { return null; }
}

async function requireAdmin(c: any): Promise<string | null> {
  const adminId = getSessionAdminId(c);
  if (!adminId) return null;
  const [admin] = await db.select({ id: admins.id, role: admins.role, email: admins.email }).from(admins).where(eq(admins.id, adminId)).limit(1);
  return admin?.role === "admin" && admin.email === INITIAL_ADMIN_EMAIL ? admin.id : null;
}

function validateCampusApplication(data: Record<string, unknown>) {
  const motivation =
    typeof data.motivation === "string" ? data.motivation.trim() : "";

  const promotionPlan =
    typeof data.promotionPlan === "string" ? data.promotionPlan.trim() : "";

  const linkedinUrl =
    typeof data.linkedinUrl === "string" ? data.linkedinUrl.trim() : "";

  if (motivation.length < 20 || motivation.length > 3000) {
    return {
      error: "Explain why you want to become an ambassador in 20 to 3000 characters.",
    };
  }

  if (promotionPlan.length < 20 || promotionPlan.length > 3000) {
    return {
      error: "Describe your promotion plan in 20 to 3000 characters.",
    };
  }

  if (typeof data.organizedEvents !== "boolean") {
    return {
      error: "Please answer whether you have organized college events or activities.",
    };
  }

  if (data.agreementAccepted !== true) {
    return {
      error: "Please accept the Campus Ambassador agreement before submitting.",
    };
  }

  if (linkedinUrl.length > 500) {
    return { error: "LinkedIn URL must be 500 characters or fewer." };
  }

  if (linkedinUrl) {
    try {
      const url = new URL(linkedinUrl);

      if (
        url.protocol !== "https:" ||
        !["linkedin.com", "www.linkedin.com"].includes(
          url.hostname.toLowerCase()
        )
      ) {
        return { error: "Enter a valid HTTPS LinkedIn profile URL." };
      }
    } catch {
      return { error: "Enter a valid LinkedIn profile URL." };
    }
  }

  return {
    value: {
      motivation,
      promotionPlan,
      organizedEvents: data.organizedEvents,
      linkedinUrl: linkedinUrl || null,
    },
  };
}

function hasDatabaseConstraint(
  error: unknown,
  constraintName: string
): boolean {
  const seen = new Set<object>();

  const inspect = (value: unknown): boolean => {
    if (!value || typeof value !== "object" || seen.has(value)) {
      return false;
    }

    seen.add(value);
    const record = value as Record<string, unknown>;

    if (record.constraint === constraintName) return true;

    if (
      typeof record.message === "string" &&
      record.message.includes(constraintName)
    ) {
      return true;
    }

    return (
      inspect(record.cause) ||
      inspect(record.sourceError) ||
      inspect(record.originalError)
    );
  };

  return inspect(error);
}

app.use(
  "/api/*",
  cors({
    origin: allowedOrigin,
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type"],
    credentials: true,
  })
);

app.get("/api/admin/session", async (c) => {
  const adminId = await requireAdmin(c);
  if (!adminId) return c.json({ error: "Admin access required." }, 401);
  const [admin] = await db.select({ id: admins.id, name: admins.name, email: admins.email, role: admins.role }).from(admins).where(eq(admins.id, adminId)).limit(1);
  return c.json({ admin });
});

app.get("/api/admin/bootstrap-status", async (c) => {
  const [{ value } = { value: 0 }] = await db.select({ value: count() }).from(admins);
  return c.json({ available: value === 0 && !!process.env.ADMIN_BOOTSTRAP_SECRET && process.env.ADMIN_BOOTSTRAP_SECRET.length >= 32 && !!process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 32 });
});

app.post("/api/admin/bootstrap", async (c) => {
  const configuredSecret = process.env.ADMIN_BOOTSTRAP_SECRET;
  if (!configuredSecret || configuredSecret.length < 32 || !process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_SESSION_SECRET.length < 32) return c.json({ error: "Admin bootstrap is not configured." }, 503);
  const data = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const suppliedSecret = typeof data.bootstrapSecret === "string" ? data.bootstrapSecret : "";
  const supplied = Buffer.from(suppliedSecret);
  const expected = Buffer.from(configuredSecret);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return c.json({ error: "Invalid bootstrap credentials." }, 403);
  const [{ value: adminCount } = { value: 0 }] = await db.select({ value: count() }).from(admins);
  if (adminCount > 0) return c.json({ error: "Bootstrap is permanently closed because an administrator already exists." }, 410);
  const email = normalizeEmail(data.email);
  const name = typeof data.name === "string" ? data.name.trim() : "";
  const password = typeof data.password === "string" ? data.password : "";
  if (email !== INITIAL_ADMIN_EMAIL) return c.json({ error: `The initial admin email must be ${INITIAL_ADMIN_EMAIL}.` }, 400);
  if (name.length < 2 || name.length > 150) return c.json({ error: "Name must be 2 to 150 characters." }, 400);
  if (password.length < 12 || password.length > 128) return c.json({ error: "Choose a password between 12 and 128 characters." }, 400);
  try {
    const passwordHash = await Bun.password.hash(password);
    const [admin] = await db.insert(admins).values({ name, email, passwordHash, role: "admin" }).returning({ id: admins.id, name: admins.name, email: admins.email, role: admins.role });
    if (!admin) return c.json({ error: "Could not create administrator." }, 500);
    setAdminSessionCookie(c, admin.id);
    return c.json({ admin }, 201);
  } catch (error) {
    console.error("Admin bootstrap failed:", error);
    return c.json({ error: "Bootstrap has already been used or could not create the account." }, 409);
  }
});

app.post("/api/admin/login", async (c) => {
  if (!process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_SESSION_SECRET.length < 32) return c.json({ error: "Admin login is not configured." }, 503);
  const data = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const email = normalizeEmail(data.email);
  const password = typeof data.password === "string" ? data.password : "";
  if (!email || !password || password.length > 128) return c.json({ error: "Enter a valid email and password." }, 400);
  if (email !== INITIAL_ADMIN_EMAIL) return c.json({ error: "Invalid email or password." }, 401);
  const [admin] = await db.select().from(admins).where(eq(admins.email, email)).limit(1);
  const validPassword = admin ? await Bun.password.verify(password, admin.passwordHash).catch(() => false) : false;
  if (!admin || admin.role !== "admin" || !validPassword) return c.json({ error: "Invalid email or password." }, 401);
  setAdminSessionCookie(c, admin.id);
  return c.json({ admin: { id: admin.id, name: admin.name, email: admin.email, role: admin.role } });
});

app.post("/api/admin/logout", (c) => {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  c.header("Set-Cookie", `${ADMIN_SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`);
  return c.json({ success: true });
});

app.get("/api/admin/overview", async (c) => {
  if (!(await requireAdmin(c))) return c.json({ error: "Admin access required." }, 403);
  try {
    const referrer = alias(students, "referrer");
    const [studentCount, testimonialPending, testimonialApproved, testimonialRejected, linkedinCount, pendingReferrals, recentTestimonials, recentLinkedin] = await Promise.all([
      db.select({ value: count() }).from(students),
      db.select({ value: count() }).from(testimonialSubmissions).where(eq(testimonialSubmissions.status, "pending")),
      db.select({ value: count() }).from(testimonialSubmissions).where(eq(testimonialSubmissions.status, "approved")),
      db.select({ value: count() }).from(testimonialSubmissions).where(eq(testimonialSubmissions.status, "rejected")),
      db.select({ value: count() }).from(linkedinSubmissions),
      db.select({ value: count() }).from(students).where(sql`${students.referredByStudentId} IS NOT NULL AND ${students.emailVerified} = false`),
      db.select({ id: testimonialSubmissions.id, type: sql<string>`'Testimonial'`, createdAt: testimonialSubmissions.createdAt, name: students.name, status: testimonialSubmissions.status }).from(testimonialSubmissions).innerJoin(students, eq(testimonialSubmissions.studentId, students.id)).orderBy(desc(testimonialSubmissions.createdAt)).limit(8),
      db.select({ id: linkedinSubmissions.id, type: sql<string>`'LinkedIn'`, createdAt: linkedinSubmissions.createdAt, name: students.name, status: linkedinSubmissions.status }).from(linkedinSubmissions).innerJoin(students, eq(linkedinSubmissions.studentId, students.id)).orderBy(desc(linkedinSubmissions.createdAt)).limit(8),
    ]);
    return c.json({ stats: {
      students: studentCount[0]?.value ?? 0,
      testimonialsPending: testimonialPending[0]?.value ?? 0,
      testimonialsApproved: testimonialApproved[0]?.value ?? 0,
      testimonialsRejected: testimonialRejected[0]?.value ?? 0,
      linkedin: linkedinCount[0]?.value ?? 0,
      referralsPending: pendingReferrals[0]?.value ?? 0,
    }, activity: [...recentTestimonials, ...recentLinkedin].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 8) });
  } catch (error) {
    console.error("Admin overview failed:", error);
    return c.json({ error: "Could not load dashboard overview." }, 500);
  }
});

app.get("/api/admin/testimonials", async (c) => {
  if (!(await requireAdmin(c))) return c.json({ error: "Admin access required." }, 403);
  const status = c.req.query("status");
  const rows = await db.select({ id: testimonialSubmissions.id, studentId: students.id, name: students.name, email: students.email, college: students.college,
    experience: testimonialSubmissions.experience, videoUrl: testimonialSubmissions.videoUrl, consentImageUrl: testimonialSubmissions.consentImageUrl,
    consentGiven: testimonialSubmissions.consentGiven, consentAt: testimonialSubmissions.consentAt, status: testimonialSubmissions.status,
    adminNote: testimonialSubmissions.adminNote, reviewedAt: testimonialSubmissions.reviewedAt, reviewedByAdminId: testimonialSubmissions.reviewedByAdminId, createdAt: testimonialSubmissions.createdAt })
    .from(testimonialSubmissions).innerJoin(students, eq(testimonialSubmissions.studentId, students.id))
    .where(status && ["pending", "approved", "rejected"].includes(status) ? eq(testimonialSubmissions.status, status) : undefined)
    .orderBy(desc(testimonialSubmissions.createdAt)).limit(200);
  return c.json({ submissions: rows });
});

app.patch("/api/admin/testimonials/:id", async (c) => {
  const reviewerId = await requireAdmin(c);
  if (!reviewerId) return c.json({ error: "Admin access required." }, 403);
  const data = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  if (data.status !== "approved" && data.status !== "rejected") return c.json({ error: "Status must be approved or rejected." }, 400);
  if (typeof data.adminNote !== "string" || data.adminNote.trim().length > 1000 || (data.status === "rejected" && !data.adminNote.trim())) return c.json({ error: "Add a rejection reason of up to 1000 characters." }, 400);
  const [submission] = await db.update(testimonialSubmissions).set({ status: data.status, adminNote: data.adminNote.trim() || null, reviewedAt: new Date(), reviewedByAdminId: reviewerId })
    .where(and(eq(testimonialSubmissions.id, c.req.param("id")), eq(testimonialSubmissions.status, "pending")))
    .returning({ id: testimonialSubmissions.id, status: testimonialSubmissions.status, adminNote: testimonialSubmissions.adminNote, reviewedAt: testimonialSubmissions.reviewedAt });
  return submission ? c.json({ submission }) : c.json({ error: "Pending testimonial not found or already reviewed." }, 409);
});

app.get("/api/admin/linkedin", async (c) => {
  if (!(await requireAdmin(c))) return c.json({ error: "Admin access required." }, 403);
  const status = c.req.query("status");
  const rows = await db.select({ id: linkedinSubmissions.id, name: students.name, email: students.email, college: students.college,
    postUrl: linkedinSubmissions.postUrl, description: linkedinSubmissions.description, consentGiven: linkedinSubmissions.consentGiven,
    consentAt: linkedinSubmissions.consentAt, status: linkedinSubmissions.status, adminNote: linkedinSubmissions.adminNote,
    reviewedAt: linkedinSubmissions.reviewedAt, createdAt: linkedinSubmissions.createdAt }).from(linkedinSubmissions)
    .innerJoin(students, eq(linkedinSubmissions.studentId, students.id))
    .where(status && ["pending", "approved", "rejected"].includes(status) ? eq(linkedinSubmissions.status, status) : undefined)
    .orderBy(desc(linkedinSubmissions.createdAt)).limit(200);
  return c.json({ submissions: rows });
});

app.patch("/api/admin/linkedin/:id", async (c) => {
  const reviewerId = await requireAdmin(c);
  if (!reviewerId) return c.json({ error: "Admin access required." }, 403);
  const data = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  if (data.status !== "approved" && data.status !== "rejected") return c.json({ error: "Status must be approved or rejected." }, 400);
  if (typeof data.adminNote !== "string" || data.adminNote.trim().length > 1000 || (data.status === "rejected" && !data.adminNote.trim())) return c.json({ error: "Add a rejection reason of up to 1000 characters." }, 400);
  const [submission] = await db.update(linkedinSubmissions).set({ status: data.status, adminNote: data.adminNote.trim() || null, reviewedAt: new Date(), reviewedByAdminId: reviewerId })
    .where(and(eq(linkedinSubmissions.id, c.req.param("id")), eq(linkedinSubmissions.status, "pending")))
    .returning({ id: linkedinSubmissions.id, status: linkedinSubmissions.status, adminNote: linkedinSubmissions.adminNote, reviewedAt: linkedinSubmissions.reviewedAt });
  return submission ? c.json({ submission }) : c.json({ error: "Pending LinkedIn submission not found or already reviewed." }, 409);
});

app.get("/api/admin/students", async (c) => {
  if (!(await requireAdmin(c))) return c.json({ error: "Admin access required." }, 403);
  const search = (c.req.query("search") ?? "").trim().slice(0, 100);
  const rows = await db.select({ id: students.id, name: students.name, email: students.email, emailVerified: students.emailVerified,
    college: students.college, branch: students.branch, degree: students.degree, currentYear: students.currentYear, phone: students.phone,
    createdAt: students.createdAt }).from(students)
    .where(search ? sql`(${students.name} ILIKE ${`%${search}%`} OR ${students.email} ILIKE ${`%${search}%`})` : undefined)
    .orderBy(desc(students.createdAt)).limit(200);
  return c.json({ students: rows });
});

app.get("/api/admin/students/:id/submissions", async (c) => {
  if (!(await requireAdmin(c))) return c.json({ error: "Admin access required." }, 403);
  const id = c.req.param("id");
  const [testimonials, linkedin, ambassador, cycleAmbassador] = await Promise.all([
    db.select({ id: testimonialSubmissions.id, type: sql<string>`'Testimonial'`, status: testimonialSubmissions.status, submittedAt: testimonialSubmissions.createdAt, note: testimonialSubmissions.adminNote }).from(testimonialSubmissions).where(eq(testimonialSubmissions.studentId, id)),
    db.select({ id: linkedinSubmissions.id, type: sql<string>`'LinkedIn'`, status: linkedinSubmissions.status, submittedAt: linkedinSubmissions.createdAt, note: linkedinSubmissions.adminNote }).from(linkedinSubmissions).where(eq(linkedinSubmissions.studentId, id)),
    db.select({ id: campusAmbassadorApplications.id, type: sql<string>`'Campus Ambassador'`, status: campusAmbassadorApplications.status, submittedAt: campusAmbassadorApplications.createdAt, note: campusAmbassadorApplications.adminNote }).from(campusAmbassadorApplications).where(eq(campusAmbassadorApplications.studentId, id)),
    db.select({ id: ambassadorCycleApplications.id, type: sql<string>`'Ambassador cycle'`, status: ambassadorCycleApplications.status, submittedAt: ambassadorCycleApplications.createdAt, note: ambassadorCycleApplications.adminNote }).from(ambassadorCycleApplications).where(eq(ambassadorCycleApplications.studentId, id)),
  ]);
  return c.json({ submissions: [...testimonials, ...linkedin, ...ambassador, ...cycleAmbassador].sort((a, b) => b.submittedAt.getTime() - a.submittedAt.getTime()) });
});

app.get("/api/admin/referrals", async (c) => {
  if (!(await requireAdmin(c))) return c.json({ error: "Admin access required." }, 403);
  const referrer = alias(students, "referrer");
  const rows = await db.select({ id: students.id, name: students.name, email: students.email, emailVerified: students.emailVerified,
    createdAt: students.createdAt, referrerName: referrer.name, referrerEmail: referrer.email })
    .from(students).innerJoin(referrer, eq(referrer.id, students.referredByStudentId))
    .orderBy(desc(students.createdAt)).limit(200);
  return c.json({ referrals: rows });
});

app.get("/api/admin/community", async (c) => {
  if (!(await requireAdmin(c))) return c.json({ error: "Admin access required." }, 403);
  const posts = await db.select({ id: communityPosts.id, studentName: students.name, studentEmail: students.email,
    experience: communityPosts.experience, videoUrl: communityPosts.videoUrl, publicationStatus: communityPosts.publicationStatus,
    consentWithdrawnAt: communityPosts.consentWithdrawnAt, createdAt: communityPosts.createdAt }).from(communityPosts)
    .innerJoin(students, eq(communityPosts.studentId, students.id)).orderBy(desc(communityPosts.createdAt)).limit(200);
  return c.json({ posts });
});

app.get("/", (c) =>
  c.json({ message: "Welcome to the ZenV Student Pilot API" })
);

app.get("/api/health", (c) =>
  c.json({
    status: "ok",
    service: "zenv-pilot-api",
    timestamp: new Date().toISOString(),
  })
);

// Public feed content is filtered by publication state and consent withdrawal.
app.get("/api/community/feed", async (c) => {
  try {
    const rows = await db.select({
      id: communityPosts.id,
      studentId: communityPosts.studentId,
      studentName: students.name,
      profileImageUrl: students.profileImageUrl,
      experience: communityPosts.experience,
      videoUrl: communityPosts.videoUrl,
      publishedAt: communityPosts.createdAt,
    }).from(communityPosts)
      .innerJoin(students, eq(communityPosts.studentId, students.id))
      .where(and(eq(communityPosts.publicationStatus, "published"), isNull(communityPosts.consentWithdrawnAt)))
      .orderBy(desc(communityPosts.createdAt));
    const ids = rows.map((row) => row.id);
    if (!ids.length) return c.json({ posts: [] });
    const [likes, comments, mine] = await Promise.all([
      db.select({ postId: communityLikes.postId }).from(communityLikes).where(inArray(communityLikes.postId, ids)),
      db.select({ postId: communityComments.postId, id: communityComments.id, name: students.name, body: communityComments.body, createdAt: communityComments.createdAt }).from(communityComments).innerJoin(students, eq(communityComments.studentId, students.id)).where(inArray(communityComments.postId, ids)).orderBy(communityComments.createdAt),
      getSessionStudentId(c) ? db.select({ postId: communityLikes.postId }).from(communityLikes).where(and(eq(communityLikes.studentId, getSessionStudentId(c)!), inArray(communityLikes.postId, ids))) : Promise.resolve([]),
    ]);
    const viewerId = getSessionStudentId(c);
    return c.json({ posts: rows.map(({ studentId: ownerId, ...row }) => ({ ...row, isMine: viewerId === ownerId, likeCount: likes.filter((like) => like.postId === row.id).length, likedByMe: mine.some((like) => like.postId === row.id), comments: comments.filter((comment) => comment.postId === row.id) })) });
  } catch (error) {
    console.error("Community feed fetch failed:", error);
    return c.json({ error: "Could not load community feed." }, 500);
  }
});

app.post("/api/community/reviews", async (c) => {
  const studentId = getSessionStudentId(c);
  if (!studentId) return c.json({ error: "Please log in first." }, 401);
  const data = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const experience = typeof data.experience === "string" ? data.experience.trim() : "";
  if (experience.length < 20 || experience.length > 3000) return c.json({ error: "Your review must be between 20 and 3000 characters." }, 400);
  if (data.consentGiven !== true) return c.json({ error: "Explicit publishing consent is required." }, 400);
  const [post] = await db.insert(communityPosts).values({ studentId, experience, videoUrl: null, consentText: WRITTEN_REVIEW_CONSENT_TEXT, consentVersion: FEED_CONSENT_VERSION, consentAt: new Date(), publicationStatus: "published" }).returning({ id: communityPosts.id, createdAt: communityPosts.createdAt });
  return c.json({ post }, 201);
});

app.post("/api/community/posts/:id/withdraw", async (c) => {
  const studentId = getSessionStudentId(c);
  if (!studentId) return c.json({ error: "Please log in first." }, 401);
  const [post] = await db.update(communityPosts).set({ consentWithdrawnAt: new Date(), publicationStatus: "withdrawn" })
    .where(and(eq(communityPosts.id, c.req.param("id")), eq(communityPosts.studentId, studentId), isNull(communityPosts.consentWithdrawnAt)))
    .returning({ id: communityPosts.id });
  return post ? c.json({ withdrawn: true }) : c.json({ error: "Feed post not found." }, 404);
});

app.post("/api/community/posts/:id/like", async (c) => {
  const studentId = getSessionStudentId(c);
  if (!studentId) return c.json({ error: "Please log in first." }, 401);
  const postId = c.req.param("id");
  const [visible] = await db.select({ id: communityPosts.id }).from(communityPosts).where(and(eq(communityPosts.id, postId), eq(communityPosts.publicationStatus, "published"), isNull(communityPosts.consentWithdrawnAt))).limit(1);
  if (!visible) return c.json({ error: "Feed post not found." }, 404);
  const [existing] = await db.select({ id: communityLikes.id }).from(communityLikes).where(and(eq(communityLikes.postId, postId), eq(communityLikes.studentId, studentId))).limit(1);
  if (existing) await db.delete(communityLikes).where(eq(communityLikes.id, existing.id));
  else await db.insert(communityLikes).values({ postId, studentId }).onConflictDoNothing();
  return c.json({ liked: !existing });
});

app.post("/api/community/posts/:id/comments", async (c) => {
  const studentId = getSessionStudentId(c);
  if (!studentId) return c.json({ error: "Please log in first." }, 401);
  const data = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const body = typeof data.body === "string" ? data.body.trim() : "";
  if (!body || body.length > 2000) return c.json({ error: "Comments must be 1 to 2000 characters." }, 400);
  const [visible] = await db.select({ id: communityPosts.id }).from(communityPosts).where(and(eq(communityPosts.id, c.req.param("id")), eq(communityPosts.publicationStatus, "published"), isNull(communityPosts.consentWithdrawnAt))).limit(1);
  if (!visible) return c.json({ error: "Feed post not found." }, 404);
  const [comment] = await db.insert(communityComments).values({ postId: visible.id, studentId, body }).returning({ id: communityComments.id, body: communityComments.body, createdAt: communityComments.createdAt });
  return c.json({ comment }, 201);
});

app.get("/api/campus-ambassador/cycles", async (c) => {
  const cycles = await db.select().from(ambassadorCycles).where(eq(ambassadorCycles.recruitmentVisible, true)).orderBy(desc(ambassadorCycles.opensAt));
  return c.json({ cycles });
});

app.get("/api/admin/campus-ambassador/cycles", async (c) => {
  if (!(await requireAdmin(c))) return c.json({ error: "Admin access required." }, 401);
  const cycles = await db.select().from(ambassadorCycles).orderBy(desc(ambassadorCycles.opensAt));
  return c.json({ cycles });
});

app.get("/api/campus-ambassador/showcase", async (c) => {
  try {
    const ambassadors = await db.select({ name: students.name, college: students.college, branch: students.branch, profileImageUrl: students.profileImageUrl, season: ambassadorCycles.season, year: ambassadorCycles.year })
      .from(ambassadorCycleProfiles).innerJoin(students, eq(ambassadorCycleProfiles.studentId, students.id))
      .innerJoin(ambassadorCycleApplications, eq(ambassadorCycleProfiles.applicationId, ambassadorCycleApplications.id))
      .innerJoin(ambassadorCycles, eq(ambassadorCycleApplications.cycleId, ambassadorCycles.id))
      .where(and(eq(ambassadorCycleProfiles.publicConsent, true), isNull(ambassadorCycleProfiles.consentWithdrawnAt), eq(ambassadorCycleApplications.status, "approved"), eq(ambassadorCycles.showcaseVisible, true)));
    return c.json({ ambassadors });
  } catch (error) {
    console.error("Ambassador showcase fetch failed:", error);
    return c.json({ error: "Could not load the ambassador showcase." }, 500);
  }
});

app.post("/api/campus-ambassador/showcase/consent", async (c) => {
  const studentId = getSessionStudentId(c);
  if (!studentId) return c.json({ error: "Please log in first." }, 401);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const consent = body.consent === true;
  const [approved] = await db.select({ id: ambassadorCycleApplications.id }).from(ambassadorCycleApplications)
    .where(and(eq(ambassadorCycleApplications.studentId, studentId), eq(ambassadorCycleApplications.status, "approved"))).orderBy(desc(ambassadorCycleApplications.createdAt)).limit(1);
  if (!approved) {
    const [legacyApproved] = await db.select({ id: campusAmbassadorApplications.id }).from(campusAmbassadorApplications)
      .where(and(eq(campusAmbassadorApplications.studentId, studentId), eq(campusAmbassadorApplications.status, "approved"))).limit(1);
    if (!legacyApproved) return c.json({ error: "Only approved ambassadors can manage showcase consent." }, 403);
    const [legacyProfile] = await db.select({ id: ambassadorProfiles.id }).from(ambassadorProfiles).where(eq(ambassadorProfiles.applicationId, legacyApproved.id)).limit(1);
    if (consent) {
      const values = { applicationId: legacyApproved.id, studentId, publicConsent: true, consentText: AMBASSADOR_PUBLIC_CONSENT_TEXT, consentVersion: AMBASSADOR_PUBLIC_CONSENT_VERSION, consentAt: new Date(), consentWithdrawnAt: null };
      if (legacyProfile) await db.update(ambassadorProfiles).set(values).where(eq(ambassadorProfiles.id, legacyProfile.id));
      else await db.insert(ambassadorProfiles).values(values);
    } else if (legacyProfile) await db.update(ambassadorProfiles).set({ publicConsent: false, consentWithdrawnAt: new Date() }).where(eq(ambassadorProfiles.id, legacyProfile.id));
    return c.json({ publicConsent: consent });
  }
  const [existing] = await db.select({ id: ambassadorCycleProfiles.id }).from(ambassadorCycleProfiles).where(eq(ambassadorCycleProfiles.applicationId, approved.id)).limit(1);
  if (consent) {
    const values = { applicationId: approved.id, studentId, publicConsent: true, consentText: AMBASSADOR_PUBLIC_CONSENT_TEXT, consentVersion: AMBASSADOR_PUBLIC_CONSENT_VERSION, consentAt: new Date(), consentWithdrawnAt: null };
    if (existing) await db.update(ambassadorCycleProfiles).set(values).where(eq(ambassadorCycleProfiles.id, existing.id));
    else await db.insert(ambassadorCycleProfiles).values(values);
  } else if (existing) {
    await db.update(ambassadorCycleProfiles).set({ publicConsent: false, consentWithdrawnAt: new Date() }).where(eq(ambassadorCycleProfiles.id, existing.id));
  }
  return c.json({ publicConsent: consent });
});

app.put("/api/admin/campus-ambassador/cycles", async (c) => {
  if (!(await requireAdmin(c))) return c.json({ error: "Admin access required." }, 401);
  const data = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const season = data.season;
  const year = Number(data.year);
  const opensAt = new Date(String(data.opensAt));
  const closesAt = new Date(String(data.closesAt));
  if (!(season === "Spring" || season === "Summer" || season === "Fall") || !Number.isInteger(year) || Number.isNaN(opensAt.getTime()) || Number.isNaN(closesAt.getTime()) || closesAt <= opensAt) return c.json({ error: "Choose a valid Spring, Summer, or Fall cycle and date range." }, 400);
  const values = { season, year, opensAt, closesAt, recruitmentVisible: data.recruitmentVisible === true, showcaseVisible: data.showcaseVisible === true };
  const [cycle] = await db.insert(ambassadorCycles).values(values).onConflictDoUpdate({ target: [ambassadorCycles.season, ambassadorCycles.year], set: { opensAt, closesAt, recruitmentVisible: values.recruitmentVisible, showcaseVisible: values.showcaseVisible } }).returning();
  return c.json({ cycle });
});

app.post("/api/admin/campus-ambassador/capacity", async (c) => {
  if (!(await requireAdmin(c))) return c.json({ error: "Admin access required." }, 401);
  const data = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const cycleId = typeof data.cycleId === "string" ? data.cycleId : "";
  const collegeName = typeof data.collegeName === "string" ? data.collegeName.trim() : "";
  const strength = Number(data.totalStudentStrength);
  if (!cycleId || !collegeName || collegeName.length > 250 || !Number.isSafeInteger(strength) || strength < 1) return c.json({ error: "Provide a cycle, college, and positive total student strength." }, 400);
  const capacity = Math.ceil(strength / 100);
  const collegeKey = collegeName.toLocaleLowerCase().replace(/\s+/g, " ");
  const [row] = await db.insert(ambassadorCollegeCapacity).values({ cycleId, collegeKey, collegeName, totalStudentStrength: strength, capacity })
    .onConflictDoUpdate({ target: [ambassadorCollegeCapacity.cycleId, ambassadorCollegeCapacity.collegeKey], set: { collegeName, totalStudentStrength: strength, capacity }, setWhere: sql`${ambassadorCollegeCapacity.reservedCount} <= ${capacity}` }).returning();
  return row ? c.json({ capacity: row }) : c.json({ error: "New capacity is below the number of reserved applications." }, 409);
});

function hashOtp(email: string, code: string) {
  if (!otpSecret) throw new Error("OTP_HASH_SECRET is not configured.");

  return createHmac("sha256", otpSecret)
    .update(`${email}:${code}`)
    .digest("hex");
}

function validOtpHash(stored: string, candidate: string) {
  const a = Buffer.from(stored, "hex");
  const b = Buffer.from(candidate, "hex");

  return a.length === b.length && timingSafeEqual(a, b);
}

function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const email = value.trim().toLowerCase();

  return email.length <= 255 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? email
    : null;
}

// Send OTP only through the configured Brevo SMTP transport.
async function sendOtp(email: string, code: string) {
  if (!brevoSmtpTransport) {
    throw new Error("Brevo SMTP email delivery is not configured.");
  }

  const subject = "Your ZenV verification code";
  const html = `
    <div style="font-family: Arial, sans-serif; padding: 20px;">
      <h2>Welcome to ZenV Student Pilot</h2>
      <p>Your email verification code is:</p>
      <p style="font-size: 28px; font-weight: bold; letter-spacing: 8px; color: #2563eb;">${code}</p>
      <p>This code expires in ${otpTtlMinutes} minutes.</p>
      <p>If you did not request this code, you can ignore this email.</p>
    </div>
  `;

  console.info("[otp-email] SMTP send attempt.");
  try {
    const result = await brevoSmtpTransport.sendMail({
      from: `ZenV Student Pilot <${process.env.GMAIL_FROM_EMAIL}>`,
      to: email,
      subject,
      html,
    });

    const matchesRecipient = (recipient: unknown) => {
      const address =
        recipient && typeof recipient === "object" && "address" in recipient
          ? recipient.address
          : recipient;
      return typeof address === "string" && address.toLowerCase() === email;
    };
    const acceptedForRecipient = result.accepted.some(matchesRecipient);
    const rejectedForRecipient = result.rejected.some(matchesRecipient);
    const responseCode = Number(result.response.match(/^\s*(\d{3})/)?.[1]);
    const smtpAccepted = acceptedForRecipient && !rejectedForRecipient &&
      Number.isInteger(responseCode) && responseCode >= 200 && responseCode < 300;

    console.info("[otp-email] SMTP result.", {
      recipientAccepted: acceptedForRecipient,
      recipientRejected: rejectedForRecipient,
      acceptedCount: result.accepted.length,
      rejectedCount: result.rejected.length,
      responseCode: Number.isInteger(responseCode) ? responseCode : null,
      status: smtpAccepted ? "accepted_by_smtp" : "not_accepted",
    });

    if (!smtpAccepted) {
      throw new Error("SMTP did not accept the OTP recipient.");
    }
  } catch (error) {
    const details = error && typeof error === "object"
      ? error as { code?: unknown; responseCode?: unknown; command?: unknown }
      : {};
    const safeCode = typeof details.code === "string" && /^[A-Z0-9_]{1,32}$/.test(details.code)
      ? details.code
      : null;
    const safeCommand = typeof details.command === "string" && /^[A-Z0-9_]{1,32}$/i.test(details.command)
      ? details.command
      : null;
    console.error("[otp-email] SMTP send failed or recipient was not accepted.", {
      code: safeCode,
      responseCode: typeof details.responseCode === "number" ? details.responseCode : null,
      command: safeCommand,
    });
    throw new Error("Could not send verification email.");
  }
}

async function issueOtp(email: string) {
  const [existing] = await db
    .select()
    .from(emailOtps)
    .where(eq(emailOtps.email, email))
    .limit(1);

  if (
    existing &&
    Date.now() - existing.createdAt.getTime() < resendCooldownMs
  ) {
    return {
      ok: false as const,
      status: 429 as const,
      message: "Please wait a minute before requesting another code.",
    };
  }

  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  if (process.env.NODE_ENV !== "production") {
    console.log(`[DEV OTP DEBUG] ${code}`);
  }
  const otpHash = hashOtp(email, code);
  const expiresAt = new Date(Date.now() + otpTtlMinutes * 60_000);

  if (existing) {
    await db
      .update(emailOtps)
      .set({
        otpHash,
        expiresAt,
        attempts: 0,
        createdAt: new Date(),
      })
      .where(eq(emailOtps.id, existing.id));
  } else {
    await db.insert(emailOtps).values({
      email,
      otpHash,
      expiresAt,
      attempts: 0,
    });
  }

  try {
    await sendOtp(email, code);
  } catch (error) {
    await db.delete(emailOtps).where(eq(emailOtps.email, email));
    throw error;
  }

  return { ok: true as const };
}

app.post("/api/auth/logout", (c) => {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  c.header("Set-Cookie", `zenv_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`);
  return c.json({ message: "Signed out successfully." });
});

app.post("/api/auth/signup", async (c) => {
  let body: unknown;

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Request body must be valid JSON." }, 400);
  }

  if (!body || typeof body !== "object") {
    return c.json({ error: "Invalid signup details." }, 400);
  }

  const data = body as Record<string, unknown>;
  const { name, password } = data;
  const email = normalizeEmail(data.email);

  const referralCode =
    data.referralCode === undefined || data.referralCode === null
      ? ""
      : typeof data.referralCode === "string"
        ? data.referralCode.trim().toUpperCase()
        : null;

  if (
    typeof name !== "string" ||
    name.trim().length < 2 ||
    name.trim().length > 150 ||
    typeof password !== "string" ||
    password.length < 8 ||
    password.length > 128 ||
    !email
  ) {
    return c.json(
      {
        error: "Enter a valid name, email, and password (8–128 characters).",
      },
      400
    );
  }

  if (referralCode === null || referralCode.length > 20) {
    return c.json({ error: "Invalid referral code." }, 400);
  }

  const [student] = await db
    .select({ id: students.id, emailVerified: students.emailVerified })
    .from(students)
    .where(eq(students.email, email))
    .limit(1);

  if (student?.emailVerified) {
    return c.json(
      { error: "An account already exists for this email." },
      409
    );
  }

  let referrer: { id: string; email: string } | undefined;

  if (referralCode) {
    [referrer] = await db
      .select({ id: students.id, email: students.email })
      .from(students)
      .where(eq(students.referralCode, referralCode))
      .limit(1);

    if (!referrer) {
      return c.json({ error: "Invalid referral code." }, 400);
    }

    if (referrer.email === email) {
      return c.json(
        { error: "You cannot use your own referral code." },
        400
      );
    }
  }

  if (!otpSecret) {
    return c.json(
      {
        error: "Email verification is not configured on the server.",
      },
      503
    );
  }

  if (!emailDeliveryConfigured) {
    return c.json(
      {
        error: "Email delivery is not configured on the server.",
      },
      503
    );
  }

  try {
    const passwordHash = await Bun.password.hash(password);

    if (student) {
      await db
        .update(students)
        .set({ name: name.trim(), passwordHash })
        .where(eq(students.id, student.id));
    } else {
      await db.insert(students).values({
        name: name.trim(),
        email,
        passwordHash,
        emailVerified: false,
        referralCode: `ZENV${randomBytes(8).toString("hex").toUpperCase()}`,
        ...(referrer ? { referredByStudentId: referrer.id } : {}),
      });
    }

    const result = await issueOtp(email);

    if (!result.ok) {
      return c.json({ error: result.message }, result.status);
    }

    return c.json({ message: "Verification code sent." }, 202);
  } catch (error) {
    console.error("Signup email delivery failed.", error);

    return c.json(
      {
        error: "Could not start signup. Please try again shortly.",
      },
      503
    );
  }
});

app.post("/api/auth/login", async (c) => {
  let body: unknown;

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid request body." }, 400);
  }

  const data =
    body && typeof body === "object"
      ? (body as Record<string, unknown>)
      : {};

  const email = normalizeEmail(data.email);
  const password =
    typeof data.password === "string" ? data.password : "";

  if (!email || !password || password.length > 128) {
    return c.json({ error: "Enter a valid email and password." }, 400);
  }

  try {
    const [student] = await db
      .select({
        name: students.name,
        email: students.email,
        passwordHash: students.passwordHash,
        emailVerified: students.emailVerified,
        id: students.id,
      })
      .from(students)
      .where(eq(students.email, email))
      .limit(1);

    if (!student) {
      return c.json({ error: "Invalid email or password." }, 401);
    }

    if (!student.emailVerified) {
      return c.json(
        {
          error: "Please verify your email before logging in.",
        },
        403
      );
    }

    const passwordValid = await Bun.password.verify(
      password,
      student.passwordHash
    );

    if (!passwordValid) {
      return c.json({ error: "Invalid email or password." }, 401);
    }

    setSessionCookie(c, student.id);

    return c.json({
      message: "Login successful.",
      student: {
        name: student.name,
        email: student.email,
      },
    });
  } catch (error) {
    console.error("Login failed:", error);

    return c.json(
      {
        error: "Unable to log in. Please try again.",
      },
      500
    );
  }
});

app.post("/api/auth/google", async (c) => {
  if (!process.env.GOOGLE_CLIENT_ID) {
    return c.json({ error: "Google login is not configured." }, 503);
  }

  try {
    const body: unknown = await c.req.json();

    const credential =
      body &&
      typeof body === "object" &&
      "credential" in body &&
      typeof body.credential === "string"
        ? body.credential
        : "";

    if (!credential || credential.length > 10000) {
      return c.json({ error: "Invalid Google credential." }, 400);
    }

    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();

    if (
      !payload?.sub ||
      !payload.email ||
      payload.email_verified !== true
    ) {
      return c.json({ error: "Google email is not verified." }, 401);
    }

    const email = normalizeEmail(payload.email);

    if (!email) {
      return c.json({ error: "Invalid email address." }, 400);
    }

    const [existing] = await db
      .select()
      .from(students)
      .where(eq(students.email, email))
      .limit(1);

    if (existing) {
      await db
        .update(students)
        .set({ emailVerified: true })
        .where(eq(students.id, existing.id));

      setSessionCookie(c, existing.id);

      return c.json({
        message: "Google login successful.",
        student: {
          name: existing.name,
          email: existing.email,
        },
      });
    }

    const name: string =
      (typeof payload.name === "string" && payload.name.trim()
        ? payload.name.trim().slice(0, 150)
        : email.split("@")[0]) || "Student";

    const passwordHash = await Bun.password.hash(
      randomBytes(32).toString("hex")
    );

    const [student] = await db
      .insert(students)
      .values({
        name,
        email,
        passwordHash,
        emailVerified: true,
        referralCode: `ZENV${randomBytes(8).toString("hex").toUpperCase()}`,
        profileImageUrl: payload.picture ?? null,
      })
      .returning({
        id: students.id,
        name: students.name,
        email: students.email,
      });

    if (!student) {
      return c.json(
        { error: "Unable to create student account." },
        500
      );
    }

    setSessionCookie(c, student.id);

    return c.json({
      message: "Google login successful.",
      student,
    });
  } catch (error) {
    console.error("Google login failed:", error);

    return c.json(
      {
        error: "Unable to sign in with Google.",
      },
      401
    );
  }
});

app.post("/api/auth/resend", async (c) => {
  let body: unknown;

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Request body must be valid JSON." }, 400);
  }

  const email = normalizeEmail(
    body && typeof body === "object"
      ? (body as Record<string, unknown>).email
      : null
  );

  if (!email) {
    return c.json({ error: "Enter a valid email address." }, 400);
  }

  const [student] = await db
    .select({ id: students.id, emailVerified: students.emailVerified })
    .from(students)
    .where(eq(students.email, email))
    .limit(1);

  if (!student || student.emailVerified) {
    return c.json({
      message: "If signup is pending, a code will be sent.",
    });
  }

  if (!emailDeliveryConfigured || !otpSecret) {
    return c.json(
      {
        error: "Email verification is not configured on the server.",
      },
      503
    );
  }

  try {
    const result = await issueOtp(email);

    if (!result.ok) {
      return c.json({ error: result.message }, result.status);
    }

    return c.json(
      { message: "A new verification code was sent." },
      202
    );
  } catch (error) {
    console.error("OTP resend failed.", error);

    return c.json(
      {
        error: "Could not send a new code. Please try again shortly.",
      },
      503
    );
  }
});

app.post("/api/auth/verify", async (c) => {
  let body: unknown;

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Request body must be valid JSON." }, 400);
  }

  const data =
    body && typeof body === "object"
      ? (body as Record<string, unknown>)
      : {};

  const email = normalizeEmail(data.email);
  const code = typeof data.code === "string" ? data.code : "";

  if (!email || !/^\d{6}$/.test(code)) {
    return c.json(
      {
        error: "Enter a valid email and six-digit code.",
      },
      400
    );
  }

  const [otp] = await db
    .select()
    .from(emailOtps)
    .where(eq(emailOtps.email, email))
    .limit(1);

  if (!otp) {
    return c.json(
      {
        error: "That code is invalid or expired. Request a new one.",
      },
      400
    );
  }

  if (otp.attempts >= maxOtpAttempts) {
    return c.json(
      { error: "Too many attempts. Request a new code." },
      429
    );
  }

  if (otp.expiresAt.getTime() <= Date.now()) {
    await db.delete(emailOtps).where(eq(emailOtps.id, otp.id));

    return c.json(
      {
        error: "That code has expired. Request a new one.",
      },
      400
    );
  }

  const candidateHash = hashOtp(email, code);

  if (!validOtpHash(otp.otpHash, candidateHash)) {
    await db
      .update(emailOtps)
      .set({ attempts: otp.attempts + 1 })
      .where(
        and(
          eq(emailOtps.id, otp.id),
          gt(emailOtps.expiresAt, new Date())
        )
      );

    return c.json({ error: "That code is incorrect." }, 400);
  }

  const [student] = await db
    .select({ id: students.id })
    .from(students)
    .where(eq(students.email, email))
    .limit(1);

  if (!student) {
    return c.json(
      {
        error: "Signup could not be found. Please start again.",
      },
      400
    );
  }

  await db
    .update(students)
    .set({ emailVerified: true })
    .where(eq(students.id, student.id));

  await db.delete(emailOtps).where(eq(emailOtps.id, otp.id));

  setSessionCookie(c, student.id);

  return c.json({
    message: "Email verified. Your account is ready.",
    nextStep: "profile",
  });
});

app.post("/api/submissions/linkedin", async (c) => {
  const studentId = getSessionStudentId(c);

  if (!studentId) {
    return c.json(
      { error: "Please log in to submit a contribution." },
      401
    );
  }

  let body: unknown;

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid request body." }, 400);
  }

  const data =
    body && typeof body === "object"
      ? (body as Record<string, unknown>)
      : {};

  const postUrl =
    typeof data.postUrl === "string" ? data.postUrl.trim() : "";

  const description =
    typeof data.description === "string"
      ? data.description.trim()
      : "";

  const consentGiven = data.consentGiven === true;

  if (!postUrl || postUrl.length > 1000) {
    return c.json({ error: "Enter a valid LinkedIn post URL." }, 400);
  }

  try {
    const parsedUrl = new URL(postUrl);

    if (
      parsedUrl.protocol !== "https:" ||
      !["linkedin.com", "www.linkedin.com"].includes(
        parsedUrl.hostname.toLowerCase()
      )
    ) {
      return c.json(
        {
          error: "Please provide a valid LinkedIn post link.",
        },
        400
      );
    }
  } catch {
    return c.json({ error: "Enter a valid LinkedIn post URL." }, 400);
  }

  if (description.length > 500) {
    return c.json(
      {
        error: "Description must be 500 characters or fewer.",
      },
      400
    );
  }

  if (!consentGiven) {
    return c.json(
      {
        error: "You must provide consent before submitting.",
      },
      400
    );
  }

  try {
    const [submission] = await db
      .insert(linkedinSubmissions)
      .values({
        studentId,
        postUrl,
        description: description || null,
        consentGiven: true,
        consentAt: new Date(),
        status: "pending",
      })
      .returning({
        id: linkedinSubmissions.id,
        status: linkedinSubmissions.status,
        createdAt: linkedinSubmissions.createdAt,
      });

    return c.json(
      {
        message: "LinkedIn contribution submitted successfully.",
        submission,
      },
      201
    );
  } catch (error) {
    console.error("LinkedIn submission failed:", error);

    return c.json(
      {
        error: "Could not submit your contribution. Please try again.",
      },
      500
    );
  }
});

app.post("/api/uploads/cloudinary-signature", async (c) => {
  const studentId = getSessionStudentId(c);

  if (!studentId) {
    return c.json({ error: "Please log in first." }, 401);
  }

  const timestamp = Math.floor(Date.now() / 1000);

  const paramsToSign = {
    timestamp,
    folder: `zenv/testimonials/${studentId}`,
  };

  try {
    const signature = cloudinary.utils.api_sign_request(
      paramsToSign,
      process.env.CLOUDINARY_API_SECRET!
    );

    return c.json({
      cloudName: process.env.CLOUDINARY_CLOUD_NAME,
      apiKey: process.env.CLOUDINARY_API_KEY,
      timestamp,
      folder: paramsToSign.folder,
      signature,
    });
  } catch (error) {
    console.error("Cloudinary signature generation failed:", error);

    return c.json(
      { error: "Could not prepare file upload." },
      500
    );
  }
});

app.post("/api/submissions/testimonial", async (c) => {
  const studentId = getSessionStudentId(c);

  if (!studentId) {
    return c.json(
      { error: "Please log in to submit your testimonial." },
      401
    );
  }

  let body: unknown;

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid request body." }, 400);
  }

  const data =
    body && typeof body === "object"
      ? (body as Record<string, unknown>)
      : {};

  const experience =
    typeof data.experience === "string" ? data.experience.trim() : "";

  const videoUrl =
    typeof data.videoUrl === "string" ? data.videoUrl.trim() : "";

  const consentImageUrl =
    typeof data.consentImageUrl === "string"
      ? data.consentImageUrl.trim()
      : "";

  const submissionMethod = data.submissionMethod;
  const consentGiven = data.consentGiven === true;
  const publishToCommunity = data.publishToCommunity === true;

  if (
    !experience ||
    experience.length < 20 ||
    experience.length > 3000
  ) {
    return c.json(
      {
        error: "Your experience must be between 20 and 3000 characters.",
      },
      400
    );
  }

  if (
    submissionMethod !== "upload" &&
    submissionMethod !== "link"
  ) {
    return c.json({ error: "Choose a valid submission method." }, 400);
  }

  if (!videoUrl || videoUrl.length > 2000) {
    return c.json({ error: "Enter a valid video URL." }, 400);
  }

  try {
    const parsedUrl = new URL(videoUrl);

    const allowedHosts = [
      "drive.google.com",
      "docs.google.com",
      "dropbox.com",
      "www.dropbox.com",
      "dl.dropboxusercontent.com",
      "res.cloudinary.com",
    ];

    if (
      parsedUrl.protocol !== "https:" ||
      !allowedHosts.includes(parsedUrl.hostname.toLowerCase())
    ) {
      return c.json(
        {
          error: "Use a valid Google Drive, Dropbox, or Cloudinary HTTPS video URL.",
        },
        400
      );
    }
  } catch {
    return c.json({ error: "Enter a valid video URL." }, 400);
  }

  if (submissionMethod === "upload") {
    if (!consentImageUrl || consentImageUrl.length > 2000) {
      return c.json(
        {
          error: "Upload your consent screenshot before submitting.",
        },
        400
      );
    }

    try {
      const parsedConsentUrl = new URL(consentImageUrl);

      if (
        parsedConsentUrl.protocol !== "https:" ||
        parsedConsentUrl.hostname.toLowerCase() !== "res.cloudinary.com"
      ) {
        return c.json(
          {
            error: "Use a valid Cloudinary consent screenshot URL.",
          },
          400
        );
      }
    } catch {
      return c.json(
        {
          error: "Enter a valid consent screenshot URL.",
        },
        400
      );
    }
  }

  if (!consentGiven) {
    return c.json(
      {
        error: "You must provide consent before submitting.",
      },
      400
    );
  }

  try {
    const [submission] = await db
      .insert(testimonialSubmissions)
      .values({
        studentId,
        experience,
        videoUrl,
        consentGiven: true,
        consentAt: new Date(),
        consentImageUrl: consentImageUrl || null,
        status: "pending",
      })
      .returning({
        id: testimonialSubmissions.id,
        status: testimonialSubmissions.status,
        createdAt: testimonialSubmissions.createdAt,
      });
    if (!submission) throw new Error("Testimonial insert returned no row.");

    // Opt-in publication is a separate record; testimonial status remains pending.
    if (publishToCommunity) await db.insert(communityPosts).values({
        testimonialId: submission.id,
        studentId,
        experience,
        videoUrl,
        consentText: FEED_CONSENT_TEXT,
        consentVersion: FEED_CONSENT_VERSION,
        consentAt: new Date(),
        publicationStatus: "published",
      });

    return c.json(
      {
        message: "Testimonial submitted successfully.",
        submission,
      },
      201
    );
  } catch (error) {
    console.error("Testimonial submission failed:", error);

    return c.json(
      {
        error: "Could not submit your testimonial. Please try again.",
      },
      500
    );
  }
});

app.get("/api/campus-ambassador/application", async (c) => {
  const studentId = getSessionStudentId(c);

  if (!studentId) {
    return c.json({ error: "Please log in first." }, 401);
  }

  try {
    const [student] = await db
      .select({
        name: students.name,
        email: students.email,
        college: students.college,
        branch: students.branch,
        currentYear: students.currentYear,
        courseDurationYears: students.courseDurationYears,
        graduationYear: students.graduationYear,
      })
      .from(students)
      .where(eq(students.id, studentId))
      .limit(1);

    if (!student) {
      return c.json({ error: "Student profile not found." }, 404);
    }

    const now = new Date();
    const [activeCycle] = await db.select({ id: ambassadorCycles.id, season: ambassadorCycles.season, year: ambassadorCycles.year, opensAt: ambassadorCycles.opensAt, closesAt: ambassadorCycles.closesAt })
      .from(ambassadorCycles).where(and(eq(ambassadorCycles.recruitmentVisible, true), sql`${ambassadorCycles.opensAt} <= ${now}`, sql`${ambassadorCycles.closesAt} >= ${now}`)).orderBy(desc(ambassadorCycles.opensAt)).limit(1);
    const [legacyApplication] = await db
      .select({
        id: campusAmbassadorApplications.id,
        cycleId: campusAmbassadorApplications.cycleId,
        motivation: campusAmbassadorApplications.motivation,
        promotionPlan: campusAmbassadorApplications.promotionPlan,
        organizedEvents: campusAmbassadorApplications.organizedEvents,
        linkedinUrl: campusAmbassadorApplications.linkedinUrl,
        agreementAccepted: campusAmbassadorApplications.agreementAccepted,
        status: campusAmbassadorApplications.status,
        submittedAt: campusAmbassadorApplications.createdAt,
        updatedAt: campusAmbassadorApplications.updatedAt,
        reviewedAt: campusAmbassadorApplications.reviewedAt,
      })
      .from(campusAmbassadorApplications)
      .where(and(eq(campusAmbassadorApplications.studentId, studentId), activeCycle ? eq(campusAmbassadorApplications.cycleId, activeCycle.id) : undefined))
      .limit(1);

    const [cycleApplication] = await db.select({
      id: ambassadorCycleApplications.id,
      cycleId: ambassadorCycleApplications.cycleId,
      motivation: ambassadorCycleApplications.motivation,
      promotionPlan: ambassadorCycleApplications.promotionPlan,
      organizedEvents: ambassadorCycleApplications.organizedEvents,
      linkedinUrl: ambassadorCycleApplications.linkedinUrl,
      agreementAccepted: ambassadorCycleApplications.agreementAccepted,
      status: ambassadorCycleApplications.status,
      submittedAt: ambassadorCycleApplications.createdAt,
      updatedAt: ambassadorCycleApplications.updatedAt,
      reviewedAt: ambassadorCycleApplications.reviewedAt,
    }).from(ambassadorCycleApplications).where(and(eq(ambassadorCycleApplications.studentId, studentId), activeCycle ? eq(ambassadorCycleApplications.cycleId, activeCycle.id) : undefined)).orderBy(desc(ambassadorCycleApplications.createdAt)).limit(1);
    const application = cycleApplication ?? (activeCycle ? null : legacyApplication);

    const [publicProfile] = cycleApplication ? await db.select({ publicConsent: ambassadorCycleProfiles.publicConsent, consentWithdrawnAt: ambassadorCycleProfiles.consentWithdrawnAt })
      .from(ambassadorCycleProfiles).where(eq(ambassadorCycleProfiles.applicationId, cycleApplication.id)).limit(1)
      : !activeCycle && legacyApplication ? await db.select({ publicConsent: ambassadorProfiles.publicConsent, consentWithdrawnAt: ambassadorProfiles.consentWithdrawnAt })
        .from(ambassadorProfiles).where(eq(ambassadorProfiles.applicationId, legacyApplication.id)).limit(1) : [];

    return c.json({ student, application: application ? { ...application, applicationType: cycleApplication ? "cycle" : "legacy", publicConsent: publicProfile?.publicConsent === true && !publicProfile.consentWithdrawnAt } : null, cycle: activeCycle ?? null });
  } catch (error) {
    console.error("Fetch Campus Ambassador application failed:", error);

    return c.json(
      {
        error: "Could not load your Campus Ambassador application.",
      },
      500
    );
  }
});

app.post("/api/campus-ambassador/application", async (c) => {
  const studentId = getSessionStudentId(c);

  if (!studentId) {
    return c.json({ error: "Please log in first." }, 401);
  }

  let body: unknown;

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid request body." }, 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return c.json({ error: "Invalid application data." }, 400);
  }

  const validation = validateCampusApplication(
    body as Record<string, unknown>
  );

  if (validation.error || !validation.value) {
    return c.json({ error: validation.error }, 400);
  }

  try {
    const [student] = await db.select({ college: students.college, currentYear: students.currentYear, graduationYear: students.graduationYear, courseDurationYears: students.courseDurationYears })
      .from(students).where(eq(students.id, studentId)).limit(1);
    const now = new Date();
    if (!student?.college?.trim()) return c.json({ error: "Add your college to your profile before applying." }, 400);
    const duration = student.courseDurationYears;
    const year = student.currentYear;
    if (!duration || !year || duration < 2 || duration > 10 || year < 1 || year > duration) return c.json({ error: "Your course duration and current year must be complete and consistent in your profile." }, 400);
    if (student.graduationYear !== null && student.graduationYear !== undefined) {
      const expectedGraduation = now.getFullYear() + duration - year;
      if (student.graduationYear < now.getFullYear() || student.graduationYear !== expectedGraduation) return c.json({ error: "Your graduation year conflicts with your course duration and current year. Update your profile before applying." }, 400);
      if (student.graduationYear === now.getFullYear() || year === duration) return c.json({ error: "Final-year students are not eligible to apply." }, 403);
    }
    if (year === duration) return c.json({ error: "Final-year students are not eligible to apply." }, 403);
    const [cycle] = await db.select().from(ambassadorCycles).where(and(eq(ambassadorCycles.recruitmentVisible, true), sql`${ambassadorCycles.opensAt} <= ${now}`, sql`${ambassadorCycles.closesAt} >= ${now}`)).orderBy(desc(ambassadorCycles.opensAt)).limit(1);
    if (!cycle) return c.json({ error: "Campus Ambassador applications are currently closed." }, 403);
    const [duplicate] = await db.select({ id: ambassadorCycleApplications.id }).from(ambassadorCycleApplications)
      .where(and(eq(ambassadorCycleApplications.studentId, studentId), eq(ambassadorCycleApplications.cycleId, cycle.id))).limit(1);
    if (duplicate) return c.json({ error: "You already have a Campus Ambassador application for this cycle." }, 409);
    const collegeKey = student.college.trim().toLocaleLowerCase().replace(/\s+/g, " ");
    // The capacity reservation and application insert share one atomic statement.
    const result = await db.execute(sql`WITH capacity_claim AS (
      UPDATE ambassador_college_capacity
      SET reserved_count = reserved_count + 1
      WHERE cycle_id = ${cycle.id}::uuid AND college_key = ${collegeKey}
        AND reserved_count < capacity
      RETURNING id
    )
    INSERT INTO ambassador_cycle_applications
      (student_id, cycle_id, motivation, promotion_plan, organized_events, linkedin_url, agreement_accepted, agreement_accepted_at)
    SELECT ${studentId}::uuid, ${cycle.id}::uuid, ${validation.value.motivation}, ${validation.value.promotionPlan}, ${validation.value.organizedEvents}, ${validation.value.linkedinUrl}, true, ${now}
    FROM capacity_claim
    RETURNING id, status, created_at`);
    const application = result.rows[0] as { id: string; status: string; created_at: Date } | undefined;
    if (!application) return c.json({ error: "Your college has no remaining ambassador places for this cycle." }, 409);

    return c.json(
      {
        message: "Your Campus Ambassador application was submitted.",
        application: { id: application.id, status: application.status, submittedAt: application.created_at },
      },
      201
    );
  } catch (error) {
    if (
      hasDatabaseConstraint(
        error,
        "ambassador_cycle_applications_student_cycle_unique"
      )
    ) {
      return c.json(
        {
          error: "You already have a Campus Ambassador application.",
        },
        409
      );
    }

    console.error("Create Campus Ambassador application failed:", error);

    return c.json(
      { error: "Could not submit your application." },
      500
    );
  }
});

app.put("/api/campus-ambassador/application", async (c) => {
  const studentId = getSessionStudentId(c);

  if (!studentId) {
    return c.json({ error: "Please log in first." }, 401);
  }

  let body: unknown;

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid request body." }, 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return c.json({ error: "Invalid application data." }, 400);
  }

  const validation = validateCampusApplication(
    body as Record<string, unknown>
  );

  if (validation.error || !validation.value) {
    return c.json({ error: validation.error }, 400);
  }

  try {
    const [cycleApplication] = await db.select({ id: ambassadorCycleApplications.id, status: ambassadorCycleApplications.status })
      .from(ambassadorCycleApplications).where(eq(ambassadorCycleApplications.studentId, studentId)).orderBy(desc(ambassadorCycleApplications.createdAt)).limit(1);
    if (cycleApplication) {
      if (cycleApplication.status !== "pending") return c.json({ error: "Applications can only be edited while Pending." }, 409);
      const [updated] = await db.update(ambassadorCycleApplications).set({ ...validation.value, agreementAccepted: true, agreementAcceptedAt: new Date(), updatedAt: new Date() })
        .where(eq(ambassadorCycleApplications.id, cycleApplication.id)).returning({ id: ambassadorCycleApplications.id, status: ambassadorCycleApplications.status, submittedAt: ambassadorCycleApplications.createdAt, updatedAt: ambassadorCycleApplications.updatedAt });
      return c.json({ message: "Your Campus Ambassador application was updated.", application: updated });
    }
    const [application] = await db
      .update(campusAmbassadorApplications)
      .set({
        ...validation.value,
        agreementAccepted: true,
        agreementAcceptedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(campusAmbassadorApplications.studentId, studentId),
          eq(campusAmbassadorApplications.status, "pending")
        )
      )
      .returning({
        id: campusAmbassadorApplications.id,
        status: campusAmbassadorApplications.status,
        submittedAt: campusAmbassadorApplications.createdAt,
        updatedAt: campusAmbassadorApplications.updatedAt,
      });

    if (application) {
      return c.json({
        message: "Your Campus Ambassador application was updated.",
        application,
      });
    }

    const [existing] = await db
      .select({ status: campusAmbassadorApplications.status })
      .from(campusAmbassadorApplications)
      .where(eq(campusAmbassadorApplications.studentId, studentId))
      .limit(1);

    return existing
      ? c.json(
          { error: "Applications can only be edited while Pending." },
          409
        )
      : c.json(
          { error: "Submit an application before editing it." },
          404
        );
  } catch (error) {
    console.error("Update Campus Ambassador application failed:", error);

    return c.json(
      { error: "Could not update your application." },
      500
    );
  }
});

app.get("/api/admin/campus-ambassador/applications", async (c) => {
  if (!(await requireAdmin(c))) return c.json({ error: "Admin access required." }, 401);

  try {
    const status = c.req.query("status");

    const legacyRows = await db
      .select({
        id: campusAmbassadorApplications.id,
        studentId: campusAmbassadorApplications.studentId,
        name: students.name,
        email: students.email,
        college: students.college,
        branch: students.branch,
        currentYear: students.currentYear,
        motivation: campusAmbassadorApplications.motivation,
        promotionPlan: campusAmbassadorApplications.promotionPlan,
        organizedEvents: campusAmbassadorApplications.organizedEvents,
        linkedinUrl: campusAmbassadorApplications.linkedinUrl,
        status: campusAmbassadorApplications.status,
        adminNote: campusAmbassadorApplications.adminNote,
        submittedAt: campusAmbassadorApplications.createdAt,
        reviewedAt: campusAmbassadorApplications.reviewedAt,
      })
      .from(campusAmbassadorApplications)
      .innerJoin(
        students,
        eq(campusAmbassadorApplications.studentId, students.id)
      )
      .where(
        status ? eq(campusAmbassadorApplications.status, status) : undefined
      )
      .orderBy(desc(campusAmbassadorApplications.createdAt));

    const cycleRows = await db.select({
      id: ambassadorCycleApplications.id,
      studentId: ambassadorCycleApplications.studentId,
      name: students.name,
      email: students.email,
      college: students.college,
      branch: students.branch,
      currentYear: students.currentYear,
      motivation: ambassadorCycleApplications.motivation,
      promotionPlan: ambassadorCycleApplications.promotionPlan,
      organizedEvents: ambassadorCycleApplications.organizedEvents,
      linkedinUrl: ambassadorCycleApplications.linkedinUrl,
      status: ambassadorCycleApplications.status,
      adminNote: ambassadorCycleApplications.adminNote,
      submittedAt: ambassadorCycleApplications.createdAt,
      reviewedAt: ambassadorCycleApplications.reviewedAt,
    }).from(ambassadorCycleApplications).innerJoin(students, eq(ambassadorCycleApplications.studentId, students.id))
      .where(status ? eq(ambassadorCycleApplications.status, status) : undefined).orderBy(desc(ambassadorCycleApplications.createdAt));

    return c.json({ applications: [...cycleRows.map((row) => ({ ...row, applicationType: "cycle" })), ...legacyRows.map((row) => ({ ...row, applicationType: "legacy" }))].sort((a, b) => b.submittedAt.getTime() - a.submittedAt.getTime()) });
  } catch (error) {
    console.error("List Campus Ambassador applications failed:", error);

    return c.json(
      { error: "Could not load applications." },
      500
    );
  }
});

app.patch("/api/admin/campus-ambassador/applications/:id", async (c) => {
  try {
    if (!(await requireAdmin(c))) return c.json({ error: "Admin access required." }, 401);
  } catch (error) {
    console.error("Admin authorization failed:", error);

    return c.json(
      { error: "Could not verify admin access." },
      500
    );
  }

  let body: unknown;

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid request body." }, 400);
  }

  const data =
    body && typeof body === "object"
      ? (body as Record<string, unknown>)
      : {};

  if (data.status !== "approved" && data.status !== "rejected") {
    return c.json(
      { error: "Status must be approved or rejected." },
      400
    );
  }

  if (
    data.adminNote !== undefined &&
    (typeof data.adminNote !== "string" ||
      data.adminNote.trim().length > 1000)
  ) {
    return c.json(
      { error: "Review note must be 1000 characters or fewer." },
      400
    );
  }

  try {
    const [cycleBefore] = await db.select({ id: ambassadorCycleApplications.id, status: ambassadorCycleApplications.status, cycleId: ambassadorCycleApplications.cycleId, studentId: ambassadorCycleApplications.studentId })
      .from(ambassadorCycleApplications).where(eq(ambassadorCycleApplications.id, c.req.param("id"))).limit(1);
    if (cycleBefore) {
      if (cycleBefore.status !== "pending") return c.json({ error: "Reviewed cycle applications cannot be changed." }, 409);
      const [cycleApplication] = await db.update(ambassadorCycleApplications).set({
        status: data.status as string,
        adminNote: typeof data.adminNote === "string" && data.adminNote.trim() ? data.adminNote.trim() : null,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      }).where(eq(ambassadorCycleApplications.id, cycleBefore.id)).returning({ id: ambassadorCycleApplications.id, status: ambassadorCycleApplications.status, adminNote: ambassadorCycleApplications.adminNote, reviewedAt: ambassadorCycleApplications.reviewedAt });
      if (data.status === "rejected") {
        const [applicant] = await db.select({ college: students.college }).from(students).where(eq(students.id, cycleBefore.studentId)).limit(1);
        if (applicant?.college) {
          const key = applicant.college.trim().toLocaleLowerCase().replace(/\s+/g, " ");
          await db.update(ambassadorCollegeCapacity).set({ reservedCount: sql`greatest(${ambassadorCollegeCapacity.reservedCount} - 1, 0)` }).where(and(eq(ambassadorCollegeCapacity.cycleId, cycleBefore.cycleId), eq(ambassadorCollegeCapacity.collegeKey, key)));
        }
      }
      return c.json({ application: cycleApplication });
    }
    const [beforeReview] = await db.select({ status: campusAmbassadorApplications.status, cycleId: campusAmbassadorApplications.cycleId, studentId: campusAmbassadorApplications.studentId })
      .from(campusAmbassadorApplications).where(eq(campusAmbassadorApplications.id, c.req.param("id"))).limit(1);
    const [application] = await db
      .update(campusAmbassadorApplications)
      .set({
        status: data.status,
        adminNote:
          typeof data.adminNote === "string" && data.adminNote.trim()
            ? data.adminNote.trim()
            : null,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(campusAmbassadorApplications.id, c.req.param("id")))
      .returning({
        id: campusAmbassadorApplications.id,
        status: campusAmbassadorApplications.status,
        adminNote: campusAmbassadorApplications.adminNote,
        reviewedAt: campusAmbassadorApplications.reviewedAt,
      });

    if (beforeReview?.status === "pending" && data.status === "rejected" && beforeReview.cycleId) {
      const [applicant] = await db.select({ college: students.college }).from(students).where(eq(students.id, beforeReview.studentId)).limit(1);
      if (applicant?.college) {
        const collegeKey = applicant.college.trim().toLocaleLowerCase().replace(/\s+/g, " ");
        await db.update(ambassadorCollegeCapacity).set({ reservedCount: sql`greatest(${ambassadorCollegeCapacity.reservedCount} - 1, 0)` })
          .where(and(eq(ambassadorCollegeCapacity.cycleId, beforeReview.cycleId), eq(ambassadorCollegeCapacity.collegeKey, collegeKey)));
      }
    }

    return application
      ? c.json({ application })
      : c.json({ error: "Application not found." }, 404);
  } catch (error) {
    console.error("Review Campus Ambassador application failed:", error);

    return c.json(
      { error: "Could not review application." },
      500
    );
  }
});

// Return only the authenticated student's existing contribution records.
app.get("/api/submissions", async (c) => {
  const studentId = getSessionStudentId(c);

  if (!studentId) {
    return c.json({ error: "Please log in first." }, 401);
  }

  try {
    const [
      linkedinRows,
      testimonialRows,
      referralRows,
      ambassadorRows,
      cycleAmbassadorRows,
    ] = await Promise.all([
      db
        .select({
          id: linkedinSubmissions.id,
          postUrl: linkedinSubmissions.postUrl,
          description: linkedinSubmissions.description,
          status: linkedinSubmissions.status,
          adminNote: linkedinSubmissions.adminNote,
          reviewedAt: linkedinSubmissions.reviewedAt,
          submittedAt: linkedinSubmissions.createdAt,
        })
        .from(linkedinSubmissions)
        .where(eq(linkedinSubmissions.studentId, studentId)),

      db
        .select({
          id: testimonialSubmissions.id,
          experience: testimonialSubmissions.experience,
          videoUrl: testimonialSubmissions.videoUrl,
          status: testimonialSubmissions.status,
          adminNote: testimonialSubmissions.adminNote,
          reviewedAt: testimonialSubmissions.reviewedAt,
          submittedAt: testimonialSubmissions.createdAt,
        })
        .from(testimonialSubmissions)
        .where(eq(testimonialSubmissions.studentId, studentId)),

      db
        .select({
          id: students.id,
          name: students.name,
          emailVerified: students.emailVerified,
          submittedAt: students.createdAt,
        })
        .from(students)
        .where(eq(students.referredByStudentId, studentId)),

      db
        .select({
          id: campusAmbassadorApplications.id,
          motivation: campusAmbassadorApplications.motivation,
          promotionPlan: campusAmbassadorApplications.promotionPlan,
          organizedEvents: campusAmbassadorApplications.organizedEvents,
          linkedinUrl: campusAmbassadorApplications.linkedinUrl,
          status: campusAmbassadorApplications.status,
          submittedAt: campusAmbassadorApplications.createdAt,
          reviewedAt: campusAmbassadorApplications.reviewedAt,
        })
        .from(campusAmbassadorApplications)
        .where(eq(campusAmbassadorApplications.studentId, studentId)),

      db.select({
        id: ambassadorCycleApplications.id,
        motivation: ambassadorCycleApplications.motivation,
        promotionPlan: ambassadorCycleApplications.promotionPlan,
        organizedEvents: ambassadorCycleApplications.organizedEvents,
        linkedinUrl: ambassadorCycleApplications.linkedinUrl,
        status: ambassadorCycleApplications.status,
        submittedAt: ambassadorCycleApplications.createdAt,
        reviewedAt: ambassadorCycleApplications.reviewedAt,
      }).from(ambassadorCycleApplications).where(eq(ambassadorCycleApplications.studentId, studentId)),
    ]);

    const formatStatus = (status: string) => ({
      status: status.trim().toLowerCase(),
      statusLabel: status
        .trim()
        .replace(/[_-]+/g, " ")
        .replace(/\b\w/g, (letter) => letter.toUpperCase()),
    });

    const submissions = [
      ...linkedinRows.map((row) => ({
        id: `linkedin:${row.id}`,
        type: "LinkedIn Contribution",
        title: "LinkedIn post",
        description: row.description ?? "",
        submittedAt: row.submittedAt,
        ...formatStatus(row.status),
        url: row.postUrl,
        adminNote: null,
        reviewedAt: row.reviewedAt,
      })),

      ...testimonialRows.map((row) => ({
        id: `testimonial:${row.id}`,
        type: "Testimonial",
        title: "Student testimonial",
        description: row.experience,
        submittedAt: row.submittedAt,
        ...formatStatus(row.status),
        url: row.videoUrl,
        adminNote: null,
        reviewedAt: row.reviewedAt,
      })),

      ...referralRows.map((row) => {
        const status = row.emailVerified
          ? "verified"
          : "pending_verification";

        return {
          id: `referral:${row.id}`,
          type: "Referral",
          title: `Referred student: ${row.name}`,
          description: row.emailVerified
            ? "The referred student has verified their email."
            : "The referred student has not verified their email yet.",
          submittedAt: row.submittedAt,
          ...formatStatus(status),
          url: null,
          adminNote: null,
          reviewedAt: null,
        };
      }),

      ...ambassadorRows.map((row) => ({
        id: `campus-ambassador:${row.id}`,
        type: "Campus Ambassador",
        title: "Campus Ambassador application",
        description: [
          row.motivation,
          `Promotion plan: ${row.promotionPlan}`,
          `Organized college events: ${row.organizedEvents ? "Yes" : "No"}`,
        ].join("\n\n"),
        submittedAt: row.submittedAt,
        ...formatStatus(row.status),
        url: row.linkedinUrl,
        adminNote: null,
        reviewedAt: row.reviewedAt,
      })),

      ...cycleAmbassadorRows.map((row) => ({
        id: `campus-ambassador-cycle:${row.id}`,
        type: "Campus Ambassador",
        title: "Campus Ambassador application",
        description: [row.motivation, `Promotion plan: ${row.promotionPlan}`, `Organized college events: ${row.organizedEvents ? "Yes" : "No"}`].join("\n\n"),
        submittedAt: row.submittedAt,
        ...formatStatus(row.status),
        url: row.linkedinUrl,
        adminNote: null,
        reviewedAt: row.reviewedAt,
      })),
    ].sort(
      (left, right) =>
        right.submittedAt.getTime() - left.submittedAt.getTime()
    );

    return c.json({ submissions });
  } catch (error) {
    console.error("Fetch student submissions failed:", error);

    return c.json(
      { error: "Could not fetch your submissions." },
      500
    );
  }
});

// GET logged-in student's profile
app.get("/api/profile", async (c) => {
  const studentId = getSessionStudentId(c);

  if (!studentId) {
    return c.json({ error: "Please log in first." }, 401);
  }

  try {
    const [profile] = await db
      .select({
        id: students.id,
        name: students.name,
        email: students.email,
        emailVerified: students.emailVerified,
        country: students.country,
        state: students.state,
        college: students.college,
        branch: students.branch,
        phone: students.phone,
        degree: students.degree,
        currentYear: students.currentYear,
        courseDurationYears: students.courseDurationYears,
        graduationYear: students.graduationYear,
        linkedinUrl: students.linkedinUrl,
        githubUrl: students.githubUrl,
        skills: students.skills,
        profileImageUrl: students.profileImageUrl,
        referralCode: students.referralCode,
        createdAt: students.createdAt,
      })
      .from(students)
      .where(eq(students.id, studentId))
      .limit(1);

    if (!profile) {
      return c.json({ error: "Student profile not found." }, 404);
    }

    return c.json({ profile });
  } catch (error) {
    console.error("Fetch profile failed:", error);

    return c.json(
      { error: "Could not fetch profile." },
      500
    );
  }
});

function getOwnedProfilePhotoPublicId(
  imageUrl: string | null,
  studentId: string
) {
  if (!imageUrl) return null;

  try {
    const url = new URL(imageUrl);

    if (url.hostname !== "res.cloudinary.com") return null;

    const segments = url.pathname.split("/").filter(Boolean);
    const uploadIndex = segments.indexOf("upload");

    if (
      uploadIndex < 0 ||
      segments[uploadIndex - 1] !== "image"
    ) {
      return null;
    }

    const assetSegments = segments.slice(uploadIndex + 1);

    if (assetSegments[0] && /^v\d+$/.test(assetSegments[0])) {
      assetSegments.shift();
    }

    const assetPath = assetSegments
      .join("/")
      .replace(/\.[^/.]+$/, "");

    const expectedPrefix = `zenv/profile-photos/${studentId}/`;

    return assetPath.startsWith(expectedPrefix)
      ? assetPath
      : null;
  } catch {
    return null;
  }
}

// Upload a profile photo to Cloudinary and save only its URL in the student's row.
app.post("/api/profile/photo", async (c) => {
  const studentId = getSessionStudentId(c);

  if (!studentId) {
    return c.json({ error: "Please log in first." }, 401);
  }

  const contentLength = Number(c.req.header("content-length") ?? 0);

  if (contentLength > maxProfilePhotoBytes + 64 * 1024) {
    return c.json(
      { error: "Profile photos must be 5 MB or smaller." },
      413
    );
  }

  let photo: File | undefined;

  try {
    const form = await c.req.parseBody();
    const value = form.photo;

    if (
      value &&
      typeof value === "object" &&
      "arrayBuffer" in value
    ) {
      photo = value as File;
    }
  } catch {
    return c.json(
      { error: "Could not read the uploaded photo." },
      400
    );
  }

  if (!photo || photo.size === 0) {
    return c.json(
      { error: "Choose a JPG, PNG, or WebP photo to upload." },
      400
    );
  }

  if (photo.size > maxProfilePhotoBytes) {
    return c.json(
      { error: "Profile photos must be 5 MB or smaller." },
      413
    );
  }

  if (!allowedProfilePhotoTypes.has(photo.type.toLowerCase())) {
    return c.json(
      { error: "Upload a JPG, JPEG, PNG, or WebP image." },
      415
    );
  }

  let uploadedPublicId: string | null = null;

  try {
    const [student] = await db
      .select({ profileImageUrl: students.profileImageUrl })
      .from(students)
      .where(eq(students.id, studentId))
      .limit(1);

    if (!student) {
      return c.json({ error: "Student profile not found." }, 404);
    }

    const upload = await new Promise<{
      secure_url: string;
      public_id: string;
      format: string;
    }>((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: `zenv/profile-photos/${studentId}`,
          resource_type: "image",
          allowed_formats: ["jpg", "jpeg", "png", "webp"],
        },
        (error, result) => {
          if (error || !result) {
            reject(
              error ?? new Error("Cloudinary returned no upload result.")
            );
          } else {
            resolve(
              result as {
                secure_url: string;
                public_id: string;
                format: string;
              }
            );
          }
        }
      );

      void photo!.arrayBuffer().then(
        (buffer) => stream.end(Buffer.from(buffer)),
        reject
      );
    });

    if (
      !["jpg", "jpeg", "png", "webp"].includes(
        upload.format.toLowerCase()
      )
    ) {
      await cloudinary.uploader.destroy(
        upload.public_id,
        { resource_type: "image" }
      );

      return c.json(
        { error: "The uploaded file is not a supported image format." },
        415
      );
    }

    uploadedPublicId = upload.public_id;

    const [updated] = await db
      .update(students)
      .set({ profileImageUrl: upload.secure_url })
      .where(eq(students.id, studentId))
      .returning({
        profileImageUrl: students.profileImageUrl,
      });

    if (!updated) {
      await cloudinary.uploader.destroy(
        upload.public_id,
        { resource_type: "image" }
      );

      return c.json(
        { error: "Student profile not found." },
        404
      );
    }

    const oldPublicId = getOwnedProfilePhotoPublicId(
      student.profileImageUrl,
      studentId
    );

    if (oldPublicId) {
      await cloudinary.uploader
        .destroy(oldPublicId, { resource_type: "image" })
        .catch((error) => {
          console.error(
            "Could not remove replaced profile photo:",
            error
          );
        });
    }

    return c.json({
      profileImageUrl: updated.profileImageUrl,
    });
  } catch (error) {
    if (uploadedPublicId) {
      await cloudinary.uploader
        .destroy(uploadedPublicId, { resource_type: "image" })
        .catch(() => undefined);
    }

    console.error("Profile photo upload failed:", error);

    return c.json(
      {
        error: "Could not upload your photo. Please try again.",
      },
      500
    );
  }
});

// Remove only the authenticated student's saved profile photo.
app.delete("/api/profile/photo", async (c) => {
  const studentId = getSessionStudentId(c);

  if (!studentId) {
    return c.json({ error: "Please log in first." }, 401);
  }

  try {
    const [student] = await db
      .select({ profileImageUrl: students.profileImageUrl })
      .from(students)
      .where(eq(students.id, studentId))
      .limit(1);

    if (!student) {
      return c.json({ error: "Student profile not found." }, 404);
    }

    await db
      .update(students)
      .set({ profileImageUrl: null })
      .where(eq(students.id, studentId));

    const publicId = getOwnedProfilePhotoPublicId(
      student.profileImageUrl,
      studentId
    );

    if (publicId) {
      await cloudinary.uploader
        .destroy(publicId, { resource_type: "image" })
        .catch((error) => {
          console.error(
            "Could not remove profile photo from Cloudinary:",
            error
          );
        });
    }

    return c.json({ profileImageUrl: null });
  } catch (error) {
    console.error("Profile photo removal failed:", error);

    return c.json(
      {
        error: "Could not remove your photo. Please try again.",
      },
      500
    );
  }
});

// GET the authenticated student's referral code, statistics and referral history.
app.get("/api/referrals", async (c) => {
  const studentId = getSessionStudentId(c);

  if (!studentId) {
    return c.json({ error: "Please log in first." }, 401);
  }

  try {
    const [student] = await db
      .select({ referralCode: students.referralCode })
      .from(students)
      .where(eq(students.id, studentId))
      .limit(1);

    if (!student) {
      return c.json(
        { error: "Student account not found." },
        404
      );
    }

    const referrals = await db
      .select({
        name: students.name,
        emailVerified: students.emailVerified,
        signedUpAt: students.createdAt,
      })
      .from(students)
      .where(eq(students.referredByStudentId, studentId))
      .orderBy(desc(students.createdAt));

    const verified = referrals.filter(
      (referral) => referral.emailVerified
    ).length;

    return c.json({
      referralCode: student.referralCode,
      statistics: {
        total: referrals.length,
        verified,
        pendingVerification: referrals.length - verified,
      },
      referrals: referrals.map((referral) => ({
        name: referral.name,
        signedUpAt: referral.signedUpAt,
        status: referral.emailVerified ? "verified" : "pending",
      })),
    });
  } catch (error) {
    console.error("Fetch referrals failed:", error);

    return c.json(
      { error: "Could not fetch referral details." },
      500
    );
  }
});

// UPDATE logged-in student's profile
app.put("/api/profile", async (c) => {
  const studentId = getSessionStudentId(c);

  if (!studentId) {
    return c.json({ error: "Please log in first." }, 401);
  }

  let body: unknown;

  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid request body." }, 400);
  }

  const data =
    body && typeof body === "object"
      ? (body as Record<string, unknown>)
      : {};

  const optionalText = (key: string, maxLength: number) => {
    const value = data[key];

    if (value === undefined || value === null || value === "") {
      return null;
    }

    if (
      typeof value !== "string" ||
      value.trim().length > maxLength
    ) {
      throw new Error(`Invalid ${key} value.`);
    }

    return value.trim() || null;
  };

  let profileData;

  try {
    const currentYear =
      data.currentYear === "" || data.currentYear == null
        ? null
        : Number(data.currentYear);

    const graduationYear =
      data.graduationYear === "" || data.graduationYear == null
        ? null
        : Number(data.graduationYear);

    const courseDurationYears = data.courseDurationYears === "" || data.courseDurationYears == null ? null : Number(data.courseDurationYears);

    if (
      currentYear !== null &&
      (!Number.isInteger(currentYear) ||
        currentYear < 1 ||
        currentYear > 10)
    ) {
      return c.json(
        { error: "Current year must be between 1 and 10." },
        400
      );
    }

    if (
      graduationYear !== null &&
      (!Number.isInteger(graduationYear) ||
        graduationYear < 2020 ||
        graduationYear > 2100)
    ) {
      return c.json(
        { error: "Enter a valid graduation year." },
        400
      );
    }
    if (courseDurationYears !== null && (!Number.isInteger(courseDurationYears) || courseDurationYears < 2 || courseDurationYears > 10)) return c.json({ error: "Course duration must be between 2 and 10 years." }, 400);

    // Only update fields explicitly included in the request.
    // This prevents partial profile edits from erasing previously saved data.
    const name = Object.prototype.hasOwnProperty.call(data, "name")
      ? optionalText("name", 150)
      : undefined;

    if (name === null) {
      return c.json({ error: "Full name is required." }, 400);
    }

    profileData = {
      ...(name !== undefined ? { name } : {}),

      ...(Object.prototype.hasOwnProperty.call(data, "country")
        ? { country: optionalText("country", 100) }
        : {}),

      ...(Object.prototype.hasOwnProperty.call(data, "state")
        ? { state: optionalText("state", 150) }
        : {}),

      ...(Object.prototype.hasOwnProperty.call(data, "college")
        ? { college: optionalText("college", 250) }
        : {}),

      ...(Object.prototype.hasOwnProperty.call(data, "branch")
        ? { branch: optionalText("branch", 150) }
        : {}),

      ...(Object.prototype.hasOwnProperty.call(data, "phone")
        ? { phone: optionalText("phone", 30) }
        : {}),

      ...(Object.prototype.hasOwnProperty.call(data, "degree")
        ? { degree: optionalText("degree", 150) }
        : {}),

      ...(Object.prototype.hasOwnProperty.call(data, "currentYear")
        ? { currentYear }
        : {}),

      ...(Object.prototype.hasOwnProperty.call(data, "graduationYear")
        ? { graduationYear }
        : {}),

      ...(Object.prototype.hasOwnProperty.call(data, "courseDurationYears")
        ? { courseDurationYears }
        : {}),

      ...(Object.prototype.hasOwnProperty.call(data, "linkedinUrl")
        ? { linkedinUrl: optionalText("linkedinUrl", 500) }
        : {}),

      ...(Object.prototype.hasOwnProperty.call(data, "githubUrl")
        ? { githubUrl: optionalText("githubUrl", 500) }
        : {}),

      ...(Object.prototype.hasOwnProperty.call(data, "skills")
        ? { skills: optionalText("skills", 1000) }
        : {}),
    };
  } catch (error) {
    return c.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Invalid profile data.",
      },
      400
    );
  }

  try {
    const [profile] = await db
      .update(students)
      .set(profileData)
      .where(eq(students.id, studentId))
      .returning({
        id: students.id,
        name: students.name,
        email: students.email,
        country: students.country,
        state: students.state,
        college: students.college,
        branch: students.branch,
        phone: students.phone,
        degree: students.degree,
        currentYear: students.currentYear,
        graduationYear: students.graduationYear,
        courseDurationYears: students.courseDurationYears,
        linkedinUrl: students.linkedinUrl,
        githubUrl: students.githubUrl,
        skills: students.skills,
      });

    if (!profile) {
      return c.json(
        { error: "Student profile not found." },
        404
      );
    }

    return c.json({
      message: "Profile updated successfully.",
      profile,
    });
  } catch (error) {
    console.error("Update profile failed:", error);

    return c.json(
      { error: "Could not update profile." },
      500
    );
  }
});

console.log("ZenV API is running on http://localhost:3000");

const port = Number(process.env.PORT) || 3000;

console.log(`ZenCube Pilot API running on port ${port}`);

export default { port, fetch: app.fetch };
