# TourPro Backend — PH Tour Management API

This is the backend API for the TourPro tour management system, built with Express 5, TypeScript, and Mongoose. It serves the React frontend (`../Frontend`) and provides REST endpoints plus live Socket.IO updates for tours, bookings, payments, users, and admin operations.

## Features

- **Auth** — JWT access/refresh tokens in httpOnly cookies, Google OAuth (Passport), email verification via OTP, password reset, auto-seeded super admin
- **Tours & destinations** — full CRUD with Cloudinary image uploads, division/tour-type management, slug-based public endpoints, SEO sitemap
- **Bookings & payments** — seat-holding bookings, SSLCommerz checkout (sandbox + live) with server-side validation, PDF invoices (PDFKit), refunds, coupons
- **Background jobs** — hourly booking lifecycle (auto-complete ended trips, cancel unpaid ones and free the seats)
- **Realtime** — Socket.IO on the same HTTP server, cookie-authenticated, per-user and admin rooms for notifications
- **Email** — Nodemailer (verification codes, payment confirmations, invoices); prints to console when SMTP is unset in development
- **AI travel assistant** — optional OpenRouter-powered chat (hidden when no key is configured)
- **Security** — helmet, rate limiting, input sanitization against MongoDB operators, CORS locked to `FRONTEND_URL` in production, admin audit logging
- **Validation & errors** — Zod validation, centralized error handling with typed error helpers

## Project Structure

```
Backend/
├── src/
│   ├── app.ts                  # Express app (helmet, CORS, session, rate limit, audit)
│   ├── server.ts               # HTTP server + Socket.IO, DB connect, job start, process guards
│   ├── app/
│   │   ├── config/             # env, cloudinary, multer, passport, socket
│   │   ├── constants.ts        # App-wide constants
│   │   ├── errorHelpers/       # Custom error classes and handlers
│   │   ├── helpers/            # Error handling utilities
│   │   ├── interfaces/         # TypeScript types and interfaces
│   │   ├── jobs/               # bookingLifecycle (hourly booking status job)
│   │   ├── middlewares/        # global errors, not-found, rate limiter, sanitization
│   │   ├── modules/            # auth, user, otp, division, tour, booking, payment,
│   │   │                       # sslcommerz, review, inquiry, notification, coupon,
│   │   │                       # stats, operations (hotels/vehicles), settings, audit,
│   │   │                       # identity, assistant, seo
│   │   ├── routes/             # Mounts every module under /api/v1/<module>
│   │   └── utils/              # JWT, email, seeding helpers
│   └── scripts/                # seedTours.ts, seedDemo.ts
├── tests/                      # Vitest suite (app, assistant, helpers)
├── PH_TOUR_API.json            # Postman collection
├── DEPLOYMENT.md               # Render + Vercel + Atlas deployment guide
├── render.yaml                 # Render blueprint
└── .env.example                # All required environment variables, documented
```

## Getting Started

### Prerequisites

- Node.js 20+
- MongoDB instance (local or MongoDB Atlas)
- Cloudinary account (tour/division images)
- SSLCommerz sandbox account (payments)

### Installation

1. Install dependencies:
   ```sh
   npm install
   ```
2. Set up environment variables:
   - Copy `.env.example` to `.env` and fill in the required values (MongoDB URI, JWT secrets, Cloudinary keys, SSLCommerz credentials, SMTP). Each variable is documented in the example file.
   - `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD` create the admin account on first start.
3. Optional: seed demo data:
   ```sh
   npm run seed:tours   # seed tours
   npm run seed:demo    # seed a full demo dataset
   ```

### Running the Server

```sh
npm run dev
```

The API starts on the `PORT` from `.env` (default 5000). Health check: `GET /`.

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Development server with auto-reload (ts-node-dev) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled build (`node dist/server.js`) |
| `npm run lint` | ESLint over `src/` |
| `npm test` | Run the Vitest test suite once |
| `npm run test:watch` | Run tests in watch mode |
| `npm run seed:tours` | Seed tours from `src/scripts/data/` |
| `npm run seed:demo` | Seed a full demo dataset |

## API Overview

All routes are mounted under `/api/v1` (see `src/app/routes/index.ts`):

`/auth`, `/user`, `/otp`, `/division`, `/tour`, `/booking`, `/payment`, `/coupon`, `/review`, `/inquiry`, `/notification`, `/stats`, `/settings`, `/vehicle`, `/hotel`, `/assistant`, `/audit`, `/identity`

- Import `PH_TOUR_API.json` into Postman for the full endpoint collection.
- Deployment walkthrough (Render + Vercel + MongoDB Atlas): see `DEPLOYMENT.md`.

## Testing

Tests use Vitest (`vitest.config.mts`):

```sh
npm test
```

## License

ISC
