# ZenCube Pilot – Referral and Testimonial Tracker

A centralized student engagement platform for managing testimonials, LinkedIn contributions, referrals, and Campus Ambassador applications.

## About the Project

ZenCube Pilot is a web-based student engagement platform developed to simplify how student contributions are submitted, organized, and tracked.

Instead of managing contributions through scattered forms and communication channels, students can use one dashboard to manage their profiles, submit activities, and track their submissions.

The platform is being developed as part of the **ZenCube Industry Readiness Fellowship – 2026 Winter Cohort**.

## Problem Statement

Student engagement activities such as testimonials, LinkedIn posts, referrals, and Campus Ambassador applications are often collected through different channels.

This makes it difficult to maintain organized records, track submission status, and manage student participation.

ZenCube Pilot addresses this problem by providing a centralized platform for student engagement and contribution tracking.

## Key Features

### 1. Student Authentication
- Student registration using email and password.
- Email OTP verification.
- Email and password login.
- Google authentication integration.
- Session-based authentication.
- Optional profile completion during signup.

### 2. Student Dashboard
- Centralized student workspace.
- Navigation across contribution modules.
- Overview of student activities.
- Access to profile and submission information.

### 3. Student Profile Management
- Personal details: name, email, phone, country, and state.
- Academic details: college, branch, degree, current year, and graduation year.
- Professional details: LinkedIn URL, GitHub URL, and skills.
- Edit and save profile information.

### 4. Testimonial Submissions
- Submit testimonial video links.
- Provide experience descriptions.
- Record submission consent.
- Track submission status.

### 5. LinkedIn Contributions
- Submit LinkedIn post URLs.
- Add contribution descriptions.
- Record consent.
- Track submission status.

### 6. Referral Module
- Student referral code generation.
- Referral attribution during signup.
- Referral tracking.
- View referral activity and verification status.

### 7. Campus Ambassador Applications
- Submit Campus Ambassador applications.
- Use existing profile information where applicable.
- Provide motivation and promotion plans.
- Record application consent.
- Track application status.

### 8. My Submissions
- View submitted activities in one place.
- View submission types and statuses.
- Filter submissions.
- Review recent contribution activity.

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
│       ├── public/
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
- PostgreSQL database (Neon or compatible provider)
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

Create the required environment files:

```text
apps/api/.env
apps/web/.env
```

Configure the required values, including:

- Database connection URL
- Session secret
- SMTP credentials
- Frontend and backend API URLs
- Google OAuth credentials

Do not commit actual credentials, API keys, or secret values.

### 4. Start the Backend

Open a terminal:

```bash
cd apps/api
bun run dev
```

The API runs at:

```text
http://localhost:3000
```

### 5. Start the Frontend

Open another terminal:

```bash
cd apps/web
bun run dev
```

The frontend runs at:

```text
http://localhost:5173
```

## Type Checking

Run the following command from the project root:

```bash
bun run typecheck
```

## Database

The project uses PostgreSQL hosted on Neon, with Drizzle ORM for schema management and database operations.

- Database schemas: `packages/db/src/schema/`
- Database migrations: `packages/db/migrations/`

Apply database migrations using the configured migration workflow.

## Development Roadmap

The following areas are intended for further development:

- Complete administrative review and approval workflows.
- Centralized admin dashboard for reviewing student contributions.
- Referral management and reporting improvements.
- CSV export for Zoho CRM integration.
- Production email configuration and deployment.
- Additional testing, validation, and security improvements.

## Repository

GitHub: https://github.com/deepthi-kolipaka/zenv-pilot

**Project:** ZenCube Pilot – Referral and Testimonial Tracker

**Program:** ZenCube Industry Readiness Fellowship – 2026 Winter Cohort
