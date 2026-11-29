# TourPro API — PH Tour Management System (Backend)

REST API and real-time server for **TourPro**, a tour booking platform for small-group trips across Bangladesh.
It handles accounts, the tour catalogue, bookings with co-travelers, SSLCommerz payments and refunds, ID
verification, promo codes, reviews, an AI travel assistant and everything the admin dashboard needs.

The website that uses this API lives in **[Tour_Management_Client](https://github.com/MRS028/Tour_Management_Client)**.

**Stack:** Node.js 22 · Express 5 · TypeScript · MongoDB (Mongoose 8) · Socket.IO · Zod · Passport (JWT, Google) ·
SSLCommerz · Cloudinary · Nodemailer · PDFKit · Vitest

---

## Features

**Travelers**
- Email/password sign-up with email verification (OTP), Google sign-in, password reset by email link.
- Browse tours by division, type, price and date; live seat counts.
- Book for a group: the server checks seats, the tour's minimum age and each co-traveler's details.
- Pay through SSLCommerz (bKash, Nagad, cards). Payments are confirmed server-to-server (validation API + IPN),
  never trusted from the browser. If the gateway is down, the booking is kept and can be paid later.
- PDF invoices, emailed on payment and downloadable any time.
- Promo codes (percentage or fixed, limits per traveler, date ranges, tour/division rules), priced on the server.
- ID verification: NID front/back and a selfie, stored privately.
- Reviews after a trip, a contact inbox and live notifications.
- **AI assistant** that searches tours, checks seats and prepares bookings, payments, cancellations and messages —
  the traveler confirms every action with a button.

**Admins**
- Tours, destinations, guides, vehicles and hotels (with contract dates).
- Bookings, refunds through the SSLCommerz refund API, reviews with replies, inbox with email replies.
- ID verification queue: approve or reject with a reason; photos open through links that expire after 10 minutes.
- Settings: company details, invoice details (super admin), notification preferences, ID verification mode
  (**off / optional / required for every booking**).
- Reports (revenue, bookings, divisions, best sellers, payment methods, promo impact), a **Needs attention** list and
  an **Activity log** of every admin action (super admin).

**Security**
- JWT in `httpOnly` cookies with refresh tokens; roles checked against the database on every request.
- Helmet headers, CORS limited to the website, rate limits on sign-in, OTP, email and promo endpoints.
- Request bodies stripped of `$` / `.` keys (MongoDB operator injection); uploads limited to JPEG/PNG/WebP up to 5 MB.
- Admins can only edit a fixed list of user fields; only the super admin manages admin accounts.
- ID documents never leave the server through user APIs; every view is audited.

---

## Getting started

Requirements: **Node.js 22+**, a MongoDB database (local or Atlas), and accounts for the services you want to use
(Cloudinary, SSLCommerz sandbox, Gmail SMTP, Google OAuth, OpenRouter).

```bash
git clone https://github.com/MRS028/PH-Tour-Management-System-Backend.git
cd PH-Tour-Management-System-Backend
npm install
cp .env.example .env      # then fill in the values
npm run seed:tours        # optional: the tour catalogue
npm run seed:demo         # optional: demo travelers, guides, bookings and reviews
npm run dev               # http://localhost:5000
```

On first start the server creates the super admin from `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD`.
Demo accounts use `@demo.tourpro.app` emails and the password `Demo@1234`; remove them with
`npm run seed:demo -- --remove`.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server with reload (ts-node-dev) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled server (`node dist/server.js`) |
| `npm test` | Run the tests once (Vitest) |
| `npm run lint` | ESLint |
| `npm run seed:tours` | Add the tour catalogue |
| `npm run seed:demo` | Add demo data (`--reset` to rebuild, `--remove` to delete) |

### Environment variables

Every variable is listed in [`.env.example`](.env.example). The main groups:

| Group | Variables |
|---|---|
| Server | `PORT`, `NODE_ENV`, `FRONTEND_URL` |
| Database | `DB_URL` |
| Auth | `JWT_SECRET`, `JWT_EXPIRES_IN`, `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRES_IN`, `BCRYPT_SALT_ROUNDS`, `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD` |
| Google sign-in | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` |
| Images | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_URL`, `CLOUDINARY_FOLDER` |
| Payments | `SSL_COMMERZ_*` (store, API URLs, success/fail/cancel URLs, optional IPN URL) |
| Email | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` (without SMTP, emails are printed to the console) |
| AI assistant | `AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY` (leave the key empty to turn it off) |
| Development | `PAYMENT_TEST_CHECKOUT` — `fallback` or `always` shows a local test checkout when the SSLCommerz sandbox is down; ignored in production |

---

## API

Base URL: `/api/v1`. Responses share one shape:

```json
{ "success": true, "message": "…", "data": {}, "meta": { "page": 1, "limit": 10, "total": 42 } }
```

Errors return `success: false`, a readable `message` and, where the website needs to react, a `code`
(e.g. `PROFILE_INCOMPLETE`, `IDENTITY_REQUIRED`, `NOT_ENOUGH_SEATS`, `PAYMENT_GATEWAY_DOWN`).

| Route | Purpose |
|---|---|
| `/auth` | Sign in, refresh, sign out, Google sign-in, change and reset password |
| `/otp` | Email verification codes |
| `/user` | Register, profile (`/me`), admin user management |
| `/division`, `/tour` | Destinations and tours (public), management (admin), guide assignments |
| `/booking` | Create (with co-travelers and promo code), my bookings, status changes |
| `/payment` | Start / retry payment, SSLCommerz success · fail · cancel · IPN, invoices, refunds |
| `/coupon` | Public offers, apply a code, promo code management |
| `/identity` | Submit NID + selfie, my status, review queue and decisions (admin) |
| `/review`, `/inquiry` | Reviews and contact messages |
| `/notification` | Notifications and preferences |
| `/assistant` | AI assistant chat and confirmed actions |
| `/vehicle`, `/hotel` | Transport and stays (admin) |
| `/settings` | Public company details, admin settings |
| `/stats` | Dashboard numbers, reports, needs-attention list |
| `/audit` | Activity log (super admin) |
| `/sitemap.xml` | Sitemap built from the tour catalogue |

Real-time events (new bookings, payments, notifications) go over Socket.IO on the same host, authenticated with the
sign-in cookie.

---

## Project structure

```
src/
├── server.ts               # connects MongoDB, starts HTTP + Socket.IO, seeds the super admin, starts jobs
├── app.ts                  # Express app: security middleware, CORS, routes, error handling
├── scripts/                # seedTours, seedDemo
└── app/
    ├── config/             # env, Cloudinary, multer, Passport, Socket.IO
    ├── middlewares/        # checkAuth, validateRequest, rate limits, sanitize, error handler
    ├── jobs/               # hourly job: completes finished trips, cancels bookings left unpaid at departure
    ├── routes/             # mounts every module under /api/v1
    ├── utils/              # email layout, QueryBuilder, tokens, responses
    └── modules/            # one folder per feature
        ├── auth  otp  user  identity
        ├── division  tour  booking  coupon
        ├── payment  sslcommerz      # payments, invoices (PDF), refunds, test checkout
        ├── review  inquiry  notification  assistant
        ├── operations                # vehicles and hotels
        └── settings  stats  audit  seo
tests/                      # Vitest: app, assistant and helper tests
```

---

## Testing

```bash
npm test
```

The tests use placeholder settings from `tests/setup.ts` and need no database or secrets. GitHub Actions runs lint,
type-check and tests on every push (`.github/workflows/ci.yml`).

## Deployment

The API runs on **Render** (`render.yaml`), the website on **Vercel**, the database on **MongoDB Atlas**.
Step-by-step instructions, every production variable and a checklist are in **[DEPLOYMENT.md](DEPLOYMENT.md)**.

## Author

**Md. Rifat Sheikh** — [@MRS028](https://github.com/MRS028)

License: ISC
