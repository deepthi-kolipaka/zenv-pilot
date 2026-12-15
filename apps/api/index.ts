
import { config } from "dotenv";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { OAuth2Client } from "google-auth-library";
import { and, desc, eq, gt } from "drizzle-orm";
import {
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import { v2 as cloudinary } from "cloudinary";

// Support running from either the repository root or apps/api.
config({ path: "apps/api/.env" });
config();

const { db } = await import("../../packages/db/src/index.ts");
const { emailOtps, students } = await import("../../packages/db/src/schema/auth.ts");
const { linkedinSubmissions } = await import("../../packages/db/src/schema/linkedin.ts");
const { testimonialSubmissions } = await import("../../packages/db/src/schema/testimonials.ts");
const { campusAmbassadorApplications } = await import("../../packages/db/src/schema/campus-ambassador.ts");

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

// Used separately for sending OTP emails through Gmail API.
const gmailOAuthClient = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET
);

const gmailApiConfigured =
  !!process.env.GOOGLE_CLIENT_ID &&
  !!process.env.GOOGLE_CLIENT_SECRET &&
  !!process.env.GMAIL_REFRESH_TOKEN &&
  !!process.env.GMAIL_FROM_EMAIL;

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

async function isConfiguredAdmin(studentId: string): Promise<boolean> {
  const adminEmails = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);

  if (adminEmails.length === 0) return false;

  const [student] = await db
    .select({ email: students.email })
    .from(students)
    .where(eq(students.id, studentId))
    .limit(1);

  return !!student && adminEmails.includes(student.email.toLowerCase());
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

// Send OTP using Gmail API and OAuth2.
async function sendOtp(email: string, code: string) {
  if (!gmailApiConfigured) {
    throw new Error("Gmail API email delivery is not configured.");
  }

  try {
    gmailOAuthClient.setCredentials({
      refresh_token: process.env.GMAIL_REFRESH_TOKEN,
    });

    const accessToken = await gmailOAuthClient.getAccessToken();

    if (!accessToken.token) {
      throw new Error("Could not obtain Gmail API access token.");
    }

    const subject = "Your ZenV verification code";

    const html = `
      <div style="font-family: Arial, sans-serif; padding: 20px;">
        <h2>Welcome to ZenV Student Pilot</h2>
        <p>Your email verification code is:</p>

        <p style="
          font-size: 28px;
          font-weight: bold;
          letter-spacing: 8px;
          color: #2563eb;
        ">
          ${code}
        </p>

        <p>This code expires in ${otpTtlMinutes} minutes.</p>

        <p>
          If you did not request this code, you can ignore this email.
        </p>
      </div>
    `;

    const message = [
      `From: "ZenV Student Pilot" <${process.env.GMAIL_FROM_EMAIL}>`,
      `To: ${email}`,
      `Subject: ${subject}`,
      "MIME-Version: 1.0",
      'Content-Type: text/html; charset="UTF-8"',
      "Content-Transfer-Encoding: 8bit",
      "",
      html,
    ].join("\r\n");

    const rawMessage = Buffer.from(message).toString("base64url");

    const response = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          raw: rawMessage,
        }),
      }
    );

    if (!response.ok) {
      const errorDetails = await response.text();

      console.error("Gmail API rejected the email:", errorDetails);

      throw new Error("Gmail API email delivery failed.");
    }

    console.log(`OTP email sent successfully to ${email}`);
  } catch (error) {
    console.error("Gmail API email delivery failed:", error);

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

  if (!gmailApiConfigured) {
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

  if (!gmailApiConfigured || !otpSecret) {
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
      })
      .from(students)
      .where(eq(students.id, studentId))
      .limit(1);

    if (!student) {
      return c.json({ error: "Student profile not found." }, 404);
    }

    const [application] = await db
      .select({
        id: campusAmbassadorApplications.id,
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
      .where(eq(campusAmbassadorApplications.studentId, studentId))
      .limit(1);

    return c.json({ student, application: application ?? null });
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
    const now = new Date();

    const [application] = await db
      .insert(campusAmbassadorApplications)
      .values({
        studentId,
        ...validation.value,
        agreementAccepted: true,
        agreementAcceptedAt: now,
      })
      .returning({
        id: campusAmbassadorApplications.id,
        status: campusAmbassadorApplications.status,
        submittedAt: campusAmbassadorApplications.createdAt,
      });

    return c.json(
      {
        message: "Your Campus Ambassador application was submitted.",
        application,
      },
      201
    );
  } catch (error) {
    if (
      hasDatabaseConstraint(
        error,
        "campus_ambassador_applications_student_id_unique"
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
  const studentId = getSessionStudentId(c);

  if (!studentId) {
    return c.json({ error: "Please log in first." }, 401);
  }

  try {
    if (!(await isConfiguredAdmin(studentId))) {
      return c.json({ error: "Admin access required." }, 403);
    }

    const status = c.req.query("status");

    const rows = await db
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

    return c.json({ applications: rows });
  } catch (error) {
    console.error("List Campus Ambassador applications failed:", error);

    return c.json(
      { error: "Could not load applications." },
      500
    );
  }
});

app.patch("/api/admin/campus-ambassador/applications/:id", async (c) => {
  const studentId = getSessionStudentId(c);

  if (!studentId) {
    return c.json({ error: "Please log in first." }, 401);
  }

  try {
    if (!(await isConfiguredAdmin(studentId))) {
      return c.json({ error: "Admin access required." }, 403);
    }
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

    if (
      currentYear !== null &&
      (!Number.isInteger(currentYear) ||
        currentYear < 1 ||
        currentYear > 6)
    ) {
      return c.json(
        { error: "Current year must be between 1 and 6." },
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
