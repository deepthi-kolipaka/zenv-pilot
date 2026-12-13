
import { config } from "dotenv";
import { Hono } from "hono";
import { cors } from "hono/cors";
import nodemailer from "nodemailer";
import { and, eq, gt } from "drizzle-orm";
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
// Support running from either the repository root or apps/api.
config({ path: "apps/api/.env" });
config();

const { db } = await import("../../packages/db/src/index.ts");
const { emailOtps, students } = await import("../../packages/db/src/schema/auth.ts");
const { linkedinSubmissions } = await import("../../packages/db/src/schema/linkedin.ts");
const { testimonialSubmissions } = await import("../../packages/db/src/schema/testimonials.ts");
const app = new Hono();
const googleClient = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID
);
const smtpConfigured =
  !!process.env.GMAIL_SMTP_HOST &&
  !!process.env.GMAIL_SMTP_USER &&
  !!process.env.GMAIL_SMTP_PASS &&
  !!process.env.GMAIL_FROM_EMAIL;

const transporter = smtpConfigured
  ? nodemailer.createTransport({
      host: process.env.GMAIL_SMTP_HOST,
      port: Number(process.env.GMAIL_SMTP_PORT ?? 587),
      secure: false,
      auth: {
        user: process.env.GMAIL_SMTP_USER,
        pass: process.env.GMAIL_SMTP_PASS,
      },
    })
  : null;

const otpSecret = process.env.OTP_HASH_SECRET;
const otpTtlMinutes = 10;
const maxOtpAttempts = 5;
const resendCooldownMs = 60_000;
const allowedOrigin = process.env.WEB_ORIGIN ?? "http://localhost:5173";

const SESSION_DURATION = 7 * 24 * 60 * 60; // 7 days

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

app.use("/api/*", cors({
  origin: allowedOrigin,
  allowMethods: ["GET", "POST", "OPTIONS"],
  allowHeaders: ["Content-Type"],
credentials: true,
}));

app.get("/", (c) => c.json({ message: "Welcome to the ZenV Student Pilot API" }));

app.get("/api/health", (c) =>
  c.json({
    status: "ok",
    service: "zenv-pilot-api",
    timestamp: new Date().toISOString(),
  })
);

function hashOtp(email: string, code: string) {
  if (!otpSecret) throw new Error("OTP_HASH_SECRET is not configured.");
  return createHmac("sha256", otpSecret).update(`${email}:${code}`).digest("hex");
}

function validOtpHash(stored: string, candidate: string) {
  const a = Buffer.from(stored, "hex");
  const b = Buffer.from(candidate, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? email
    : null;
}

async function sendOtp(email: string, code: string) {
  if (!transporter || !process.env.GMAIL_FROM_EMAIL) {
    throw new Error("Email delivery is not configured.");
  }

  try {
    await transporter.sendMail({
      from: `"ZenV Student Pilot" <${process.env.GMAIL_FROM_EMAIL}>`,
      to: email,
      subject: "Your ZenV verification code",
      text: `Your ZenV verification code is ${code}. It expires in ${otpTtlMinutes} minutes. If you did not request this, you can ignore this email.`,
      html: `<p>Your ZenV verification code is:</p><p style="font-size:28px;font-weight:700;letter-spacing:8px">${code}</p><p>It expires in ${otpTtlMinutes} minutes. If you did not request this, you can ignore this email.</p>`,
    });
  } catch (error) {
    console.error("Gmail SMTP rejected the email:", error);
    throw new Error("Could not send verification email.");
  }
}

async function issueOtp(email: string) {
  const [existing] = await db
    .select()
    .from(emailOtps)
    .where(eq(emailOtps.email, email))
    .limit(1);

  if (existing && Date.now() - existing.createdAt.getTime() < resendCooldownMs) {
    return {
      ok: false as const,
      status: 429 as const,
      message: "Please wait a minute before requesting another code.",
    };
  }

  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const otpHash = hashOtp(email, code);
  const expiresAt = new Date(Date.now() + otpTtlMinutes * 60_000);

  if (existing) {
    await db
      .update(emailOtps)
      .set({ otpHash, expiresAt, attempts: 0, createdAt: new Date() })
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

  const { name, password } = body as Record<string, unknown>;
  const email = normalizeEmail((body as Record<string, unknown>).email);

  if (
    typeof name !== "string" ||
    name.trim().length < 2 ||
    name.trim().length > 150 ||
    typeof password !== "string" ||
    password.length < 8 ||
    password.length > 128 ||
    !email
  ) {
    return c.json({
      error: "Enter a valid name, email, and password (8–128 characters).",
    }, 400);
  }

  const [student] = await db
    .select({ id: students.id, emailVerified: students.emailVerified })
    .from(students)
    .where(eq(students.email, email))
    .limit(1);

  if (student?.emailVerified) {
    return c.json({ error: "An account already exists for this email." }, 409);
  }

  if (!otpSecret) {
    return c.json({
      error: "Email verification is not configured on the server.",
    }, 503);
  }

  if (!transporter || !process.env.GMAIL_FROM_EMAIL) {
    return c.json({
      error: "Email delivery is not configured on the server.",
    }, 503);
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
      });
    }

    const result = await issueOtp(email);

    if (!result.ok) {
      return c.json({ error: result.message }, result.status);
    }

    return c.json({ message: "Verification code sent." }, 202);
  } catch (error) {
    console.error("Signup email delivery failed.", error);
    return c.json({
      error: "Could not start signup. Please try again shortly.",
    }, 503);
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
      return c.json({
        error: "Please verify your email before logging in.",
      }, 403);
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
    return c.json({
      error: "Unable to log in. Please try again.",
    }, 500);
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
      }).returning({
  id: students.id,
  name: students.name,
  email: students.email,
});
if (!student) {
  return c.json({ error: "Unable to create student account." }, 500);
}

setSessionCookie(c, student.id);
    return c.json({
      message: "Google login successful.",
      student,
    });
  } catch (error) {
    console.error("Google login failed:", error);
    return c.json({
      error: "Unable to sign in with Google.",
    }, 401);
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

  if (!transporter || !process.env.GMAIL_FROM_EMAIL || !otpSecret) {
    return c.json({
      error: "Email verification is not configured on the server.",
    }, 503);
  }

  try {
    const result = await issueOtp(email);

    if (!result.ok) {
      return c.json({ error: result.message }, result.status);
    }

    return c.json({ message: "A new verification code was sent." }, 202);
  } catch (error) {
    console.error("OTP resend failed.", error);
    return c.json({
      error: "Could not send a new code. Please try again shortly.",
    }, 503);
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
    return c.json({
      error: "Enter a valid email and six-digit code.",
    }, 400);
  }

  const [otp] = await db
    .select()
    .from(emailOtps)
    .where(eq(emailOtps.email, email))
    .limit(1);

  if (!otp) {
    return c.json({
      error: "That code is invalid or expired. Request a new one.",
    }, 400);
  }

  if (otp.attempts >= maxOtpAttempts) {
    return c.json({ error: "Too many attempts. Request a new code." }, 429);
  }

  if (otp.expiresAt.getTime() <= Date.now()) {
    await db.delete(emailOtps).where(eq(emailOtps.id, otp.id));
    return c.json({
      error: "That code has expired. Request a new one.",
    }, 400);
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
    return c.json({
      error: "Signup could not be found. Please start again.",
    }, 400);
  }

  await db
  .update(students)
  .set({ emailVerified: true })
  .where(eq(students.id, student.id));

await db.delete(emailOtps).where(eq(emailOtps.id, otp.id));

setSessionCookie(c, student.id);

return c.json({
  message: "Email verified. Your account is ready.",
});
});

app.post("/api/submissions/linkedin", async (c) => {
  const studentId = getSessionStudentId(c);

  if (!studentId) {
    return c.json({ error: "Please log in to submit a contribution." }, 401);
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
      return c.json({
        error: "Please provide a valid LinkedIn post link.",
      }, 400);
    }
  } catch {
    return c.json({ error: "Enter a valid LinkedIn post URL." }, 400);
  }

  if (description.length > 500) {
    return c.json({
      error: "Description must be 500 characters or fewer.",
    }, 400);
  }

  if (!consentGiven) {
    return c.json({
      error: "You must provide consent before submitting.",
    }, 400);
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

    return c.json({
      message: "LinkedIn contribution submitted successfully.",
      submission,
    }, 201);
  } catch (error) {
    console.error("LinkedIn submission failed:", error);

    return c.json({
      error: "Could not submit your contribution. Please try again.",
    }, 500);
  }
});
app.post("/api/submissions/testimonial", async (c) => {
  const studentId = getSessionStudentId(c);

  if (!studentId) {
    return c.json({ error: "Please log in to submit your testimonial." }, 401);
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

  const consentGiven = data.consentGiven === true;

  if (!experience || experience.length < 20 || experience.length > 3000) {
    return c.json({
      error: "Your experience must be between 20 and 3000 characters.",
    }, 400);
  }

  if (!videoUrl || videoUrl.length > 2000) {
    return c.json({ error: "Enter a valid video link." }, 400);
  }

  try {
    const parsedUrl = new URL(videoUrl);

    const allowedHosts = [
      "drive.google.com",
      "docs.google.com",
      "dropbox.com",
      "www.dropbox.com",
      "dl.dropboxusercontent.com",
    ];

    if (
      parsedUrl.protocol !== "https:" ||
      !allowedHosts.includes(parsedUrl.hostname.toLowerCase())
    ) {
      return c.json({
        error: "Use a valid Google Drive or Dropbox HTTPS video link.",
      }, 400);
    }
  } catch {
    return c.json({ error: "Enter a valid video link." }, 400);
  }

  if (!consentGiven) {
    return c.json({
      error: "You must provide consent before submitting.",
    }, 400);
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
        status: "pending",
      })
      .returning({
        id: testimonialSubmissions.id,
        status: testimonialSubmissions.status,
        createdAt: testimonialSubmissions.createdAt,
      });

    return c.json({
      message: "Testimonial submitted successfully.",
      submission,
    }, 201);
  } catch (error) {
    console.error("Testimonial submission failed:", error);

    return c.json({
      error: "Could not submit your testimonial. Please try again.",
    }, 500);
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
    return c.json({ error: "Could not fetch profile." }, 500);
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

    if (typeof value !== "string" || value.trim().length > maxLength) {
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

    if (
      currentYear !== null &&
      (!Number.isInteger(currentYear) || currentYear < 1 || currentYear > 6)
    ) {
      return c.json({ error: "Current year must be between 1 and 6." }, 400);
    }

    if (
      graduationYear !== null &&
      (!Number.isInteger(graduationYear) ||
        graduationYear < 2020 ||
        graduationYear > 2100)
    ) {
      return c.json({ error: "Enter a valid graduation year." }, 400);
    }

    profileData = {
      country: optionalText("country", 100),
      state: optionalText("state", 150),
      college: optionalText("college", 250),
      branch: optionalText("branch", 150),
      phone: optionalText("phone", 30),
      degree: optionalText("degree", 150),
      currentYear,
      graduationYear,
      linkedinUrl: optionalText("linkedinUrl", 500),
      githubUrl: optionalText("githubUrl", 500),
      skills: optionalText("skills", 1000),
    };
  } catch (error) {
    return c.json({
      error: error instanceof Error ? error.message : "Invalid profile data.",
    }, 400);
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
        linkedinUrl: students.linkedinUrl,
        githubUrl: students.githubUrl,
        skills: students.skills,
      });

    if (!profile) {
      return c.json({ error: "Student profile not found." }, 404);
    }

    return c.json({
      message: "Profile updated successfully.",
      profile,
    });
  } catch (error) {
    console.error("Update profile failed:", error);
    return c.json({ error: "Could not update profile." }, 500);
  }
});

console.log("ZenV API is running on http://localhost:3000");

export default { port: 3000, fetch: app.fetch };
