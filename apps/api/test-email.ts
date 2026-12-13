
import { config } from "dotenv";
import { Resend } from "resend";

config();

const apiKey = process.env.RESEND_API_KEY;
const from = process.env.EMAIL_FROM;
const to = process.env.TEST_EMAIL;

if (!apiKey || !from || !to) {
  throw new Error("Missing RESEND_API_KEY, EMAIL_FROM, or TEST_EMAIL in .env");
}

const resend = new Resend(apiKey);

const { data, error } = await resend.emails.send({
  from,
  to: [to],
  subject: "ZenV Student Pilot - Email Test",
  html: "<h2>Email test successful!</h2><p>Your ZenV email service is working.</p>",
});

if (error) {
  console.error("Email sending failed:", error);
  process.exit(1);
}

console.log("Test email sent successfully!");
console.log("Email ID:", data?.id);
