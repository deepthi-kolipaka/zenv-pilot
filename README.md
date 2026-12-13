# ZenV Student Pilot

A centralized student engagement platform designed to help students submit testimonials, share LinkedIn contributions, participate in referrals, and apply for campus ambassador opportunities.

## About the Project

ZenV Student Pilot is a web-based platform that simplifies student engagement and contribution tracking. It provides students with a workspace to manage their profiles and submit their contributions, while creating a foundation for administrative review and engagement management.

## Problem Statement

Student contributions such as testimonials, LinkedIn posts, referrals, and ambassador applications can be difficult to collect and manage through scattered communication channels.

ZenV Student Pilot aims to bring these activities into one centralized platform, making submissions easier to organize and track.

## Key Features

### Student Authentication
- Student registration using name, email, and password.
- Email OTP verification.
- Email and password login.
- Google authentication integration.
- Session-based authentication.

### Student Dashboard
- Centralized student workspace.
- Navigation across different contribution modules.
- Overview of student activities.

### My Profile
- Personal details: name, email, phone, country, and state.
- Academic details: college, branch, degree, current year, and graduation year.
- Professional details: LinkedIn URL, GitHub URL, and skills.
- Edit and save profile information.

### Testimonials
- Submit testimonial video links.
- Add experience descriptions.
- Record consent for submissions.
- Submission status tracking.

### LinkedIn Contributions
- Submit LinkedIn post links.
- Include contribution details.
- Record consent and submission status.

### Planned / Future Modules
- Referral submission and tracking.
- Campus ambassador applications.
- Admin approval workflows.
- CSV export for Zoho CRM integration.

## Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite |
| Styling | CSS |
| Backend | Bun, Hono |
| Database | PostgreSQL (Neon) |
| ORM | Drizzle ORM |
| Authentication | Session-based authentication, Google OAuth |
| Email Verification | Nodemailer, SMTP |
| Package Management | Bun |
| Monorepo Management | Turborepo |

## Project Structure

```text
zenv-pilot/
├── apps/
│   ├── api/
│   │   ├── index.ts
│   │   └── package.json
│   └── web/
│       ├── src/
│       │   ├── App.tsx
│       │   ├── App.css
│       │   └── main.tsx
│       └── package.json
├── packages/
│   └── db/
│       ├── migrations/
│       └── src/
│           ├── index.ts
│           └── schema/
├── package.json
├── bun.lock
└── turbo.json
```

## Getting Started

### Prerequisites

- [Bun](https://bun.sh/)
- Node.js (if required by your environment)
- PostgreSQL database (Neon or compatible PostgreSQL provider)
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/deepthi-kolipaka/zenv-pilot.git
cd zenv-pilot
```

### 2. Install Dependencies

```bash
bun install
```

### 3. Configure Environment Variables

Create the required `.env` files using the example configuration:

```text
apps/api/.env
apps/web/.env
```

Configure the required database connection, session secret, email SMTP credentials, frontend API URL, and Google OAuth settings.

Do not commit actual credentials or secret keys.

### 4. Start the Backend

```bash
cd apps/api
bun run dev
```

API runs at:

```text
http://localhost:3000
```

### 5. Start the Frontend

Open another terminal:

```bash
cd apps/web
bun run dev
```

Frontend runs at:

```text
http://localhost:5173
```

## Type Checking

From the project root:

```bash
bun run typecheck
```

## Database

The project uses Drizzle ORM with PostgreSQL.

Database schema files are maintained in:

```text
packages/db/src/schema/
```

Database migration files are maintained in:

```text
packages/db/migrations/
```

Apply migrations using the configured database migration workflow.

## Current Development Status

- [x] Student registration and email verification
- [x] Login and authentication integration
- [x] Student dashboard
- [x] Testimonial submission
- [x] LinkedIn contribution submission
- [x] Student profile API and database fields
- [x] Profile management interface implementation
- [ ] Complete profile UI testing
- [ ] Referral module
- [ ] Campus ambassador module
- [ ] Admin approval workflow
- [ ] Zoho CRM CSV integration

## Repository

GitHub: https://github.com/deepthi-kolipaka/zenv-pilot

---

**ZenV Student Pilot**  
Developed as part of the ZenCube Industry Readiness Fellowship – 2026 Winter Cohort.
