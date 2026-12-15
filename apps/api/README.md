# ZenV API

## Signup verification configuration

The API reads these variables from the process environment or `apps/api/.env`:

- `DATABASE_URL` or `DATABASE_URL_POOLED`
- `RESEND_API_KEY`
- `EMAIL_FROM` (a sender address verified with Resend)
- `OTP_HASH_SECRET` (a long, random secret used to hash verification codes)
- `WEB_ORIGIN` (optional; defaults to `http://localhost:5173`)
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` for testimonial, consent, and profile-photo uploads

The web app can set `VITE_API_URL` to the API origin. It defaults to `http://localhost:3000`.

## Run locally

From the repository root, run `bun --cwd apps/api run dev` and `bun --cwd apps/web run dev` in separate terminals.

Apply the database migration before starting signup. From `packages/db`, run `bun run db:migrate`. Generate future schema migrations there with `bun run db:generate`.

Profile photos are uploaded by the authenticated API to Cloudinary, limited to JPG/JPEG, PNG, or WebP files up to 5 MB, and saved as a URL in `students.profile_image_url`. Keep the Cloudinary API secret on the server; the photo endpoint never accepts a student ID from the client.

## Auth endpoints

- `POST /api/auth/signup` with `{ name, email, password }` creates or refreshes a pending account and emails a six-digit code.
- `POST /api/auth/verify` with `{ email, code }` verifies the address and activates the account.
- `POST /api/auth/resend` with `{ email }` issues another code after the resend cooldown.

Codes expire after ten minutes and allow five attempts. Only an OTP hash is stored. Signup passwords are hashed with Bun's password hashing API. Verification activates the account; password login and persistent sessions are not implemented by this flow.
