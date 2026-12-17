# ZenV API

## Signup verification configuration

The API reads these variables from the process environment or `apps/api/.env`:

- `DATABASE_URL` or `DATABASE_URL_POOLED`
- `BREVO_SMTP_HOST`, `BREVO_SMTP_PORT`, `BREVO_SMTP_USER`, `BREVO_SMTP_PASS`, and `GMAIL_FROM_EMAIL` for student OTP delivery through Brevo SMTP
- `OTP_HASH_SECRET` (a long, random secret used to hash verification codes)
- `SESSION_SECRET` for student sessions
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

## Separate administrator portal

Admin accounts are stored in the separate `admins` table and do not use student accounts. Passwords are hashed by Bun's Argon2id password hashing implementation. Admin sessions use the independent `ADMIN_SESSION_SECRET` and the `zenv_admin_session` HttpOnly cookie.

1. Set `ADMIN_SESSION_SECRET` and `ADMIN_BOOTSTRAP_SECRET` to unique random values of at least 32 characters in the API environment.
2. Apply the database migrations after reviewing them. `0010_admin_accounts.sql` creates the separate admin table; `0011_admin_reviewers.sql` adds reviewer references to that table. Migration `0009_admin_reviewers.sql` retains its nullable legacy student reviewer fields for data compatibility.
3. Open `/?page=admin-bootstrap` over HTTPS, enter `deepthikolipakaaa@gmail.com`, your name, a new password of at least 12 characters, and the one-time bootstrap secret. The form does not save these values in browser storage.
4. After the first admin is created, the API refuses bootstrap because the `admins` table is no longer empty. Remove `ADMIN_BOOTSTRAP_SECRET` from the server environment. Sign in later at `/?page=admin-login`.

There is no public admin registration or additional-admin provisioning endpoint. Bootstrap is a one-time, secret-gated setup locked to the designated email. All dashboard APIs verify the separate admin session server-side. Student sessions do not grant admin access. Do not reuse the student `SESSION_SECRET` for `ADMIN_SESSION_SECRET`.
