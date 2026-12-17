import { config } from "dotenv";
import nodemailer from "nodemailer";
import { fileURLToPath } from "node:url";

config({ path: fileURLToPath(new URL(".env", import.meta.url)) });

const smtpHost = process.env.BREVO_SMTP_HOST;
const smtpPort = Number(process.env.BREVO_SMTP_PORT);
const smtpUser = process.env.BREVO_SMTP_USER;
const smtpPassword = process.env.BREVO_SMTP_PASS;
const sender = process.env.GMAIL_FROM_EMAIL;
const recipient = process.env.TEST_EMAIL;

if (!smtpHost || !smtpPort || !smtpUser || !smtpPassword || !sender || !recipient) {
  throw new Error("Missing Brevo SMTP settings, GMAIL_FROM_EMAIL, or TEST_EMAIL in apps/api/.env");
}

const transport = nodemailer.createTransport({
  host: smtpHost,
  port: smtpPort,
  secure: smtpPort === 465,
  auth: { user: smtpUser, pass: smtpPassword },
});

try {
  const result = await transport.sendMail({
    from: `ZenV Student Pilot <${sender}>`,
    to: recipient,
    subject: "ZenV Student Pilot - Email Test",
    text: "This is a ZenV email delivery test.",
  });

  const matchesRecipient = (item: unknown) => {
    const address =
      item && typeof item === "object" && "address" in item ? item.address : item;
    return typeof address === "string" && address.toLowerCase() === recipient.toLowerCase();
  };
  const recipientAccepted = result.accepted.some(matchesRecipient);
  const recipientRejected = result.rejected.some(matchesRecipient);
  const responseCode = Number(result.response.match(/^\s*(\d{3})/)?.[1]);
  if (!recipientAccepted || recipientRejected || responseCode < 200 || responseCode >= 300) {
    throw new Error("SMTP did not accept the test recipient.");
  }

  console.log("Test message accepted by SMTP.");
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
  console.error("Test message failed.", {
    code: safeCode,
    responseCode: typeof details.responseCode === "number" ? details.responseCode : null,
    command: safeCommand,
  });
  process.exitCode = 1;
} finally {
  transport.close();
}
