# Deploying TourPro

The API (this repo) and the website ([Tour_Management_Client](https://github.com/MRS028/Tour_Management_Client)) deploy separately:

| Part | Host | Config in repo |
|---|---|---|
| API — Express 5, Socket.IO, background booking job | **Render** web service | `render.yaml` |
| Website — React 19 + Vite | **Vercel** | `vercel.json` in the client repo |
| Database | **MongoDB Atlas** | `DB_URL` |
| Images, ID documents | **Cloudinary** | `CLOUDINARY_*` |

Why not the API on Vercel too? Vercel runs code as short-lived functions: Socket.IO (live notifications) and the
hourly booking job need a server that stays up, which Render provides.

Deploy in this order — each step needs a URL from the previous one.

---

## 1. Database — MongoDB Atlas

1. Create a cluster (the free M0 tier is enough to start) and a database user with a strong password.
2. **Network Access** → add `0.0.0.0/0`. Render's free plan has no fixed outgoing IP address.
3. **Connect → Drivers** → copy the connection string, put the password in and add a database name:
   `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/tourpro?retryWrites=true&w=majority`
4. Optional, from your machine with `DB_URL` pointing at Atlas:
   - `npm run seed:tours` — the tour catalogue
   - `npm run seed:demo` — demo travelers, guides, bookings and reviews (remove later with `npm run seed:demo -- --remove`)

## 2. API — Render

1. Push this repo to GitHub.
2. Render → **New → Blueprint** → choose this repo. Render reads `render.yaml`, generates `JWT_SECRET` and
   `JWT_REFRESH_SECRET` itself, and asks for every value marked `sync: false`.
3. Fill them in. Use the service URL Render shows (e.g. `https://tourpro-api.onrender.com`, called `<api>` below).
   For `FRONTEND_URL` use a placeholder now and fix it in step 4.

| Variable | Value |
|---|---|
| `DB_URL` | the Atlas connection string |
| `FRONTEND_URL` | `https://<site>.vercel.app` — exact, no trailing slash (CORS allows only this origin) |
| `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD` | the first admin account, created on first start |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Cloud → OAuth client |
| `GOOGLE_CALLBACK_URL` | `https://<api>/api/v1/auth/google/callback` |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_URL` | Cloudinary dashboard |
| `SSL_COMMERZ_STORE_ID`, `SSL_COMMERZ_STORE_PASSWORD` | SSLCommerz store credentials |
| `SSL_COMMERZ_PAYMNET_API` | sandbox `https://sandbox.sslcommerz.com/gwprocess/v4/api.php` · live `https://securepay.sslcommerz.com/gwprocess/v4/api.php` |
| `SSL_COMMERZ_VALIDATION_API` | sandbox `https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php` · live `https://securepay.sslcommerz.com/validator/api/validationserverAPI.php` |
| `SSL_COMMERZ_SUCCESS_BACKEND_URL` / `_FAIL_` / `_CANCEL_` | `https://<api>/api/v1/payment/success` · `/fail` · `/cancel` |
| `SSL_COMMERZ_SUCCESS_FRONTEND_URL` / `_FAIL_` / `_CANCEL_` | `https://<site>/payment/success` · `/fail` · `/cancel` |
| `SSL_COMMERZ_IPN_URL` | `https://<api>/api/v1/payment/ipn` (also set it in the SSLCommerz merchant panel) |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | e.g. Gmail: `smtp.gmail.com`, the address, an **app password**, `TourPro <address>` |
| `AI_API_KEY` | OpenRouter key (leave empty to turn the assistant off) |

4. Deploy. Render runs `npm ci && npm run build`, then `npm start` (`node dist/server.js`). Health check: `GET /`.
5. In **Google Cloud → Credentials → OAuth client**, add `https://<api>/api/v1/auth/google/callback` to
   *Authorized redirect URIs*.

Good to know:
- `NODE_ENV=production` (set by the blueprint) turns on `Secure; SameSite=None` cookies, trusts Render's proxy for
  client IP addresses, and hides error stack traces.
- The local test checkout (`PAYMENT_TEST_CHECKOUT`) is always off in production. If the SSLCommerz sandbox is down,
  bookings are saved and travelers can pay later from My bookings.
- The free plan sleeps after 15 minutes without traffic: the next request takes 30–50 seconds and the booking job
  only runs while the service is awake. The Starter plan keeps it running.
- Rate limits and Socket.IO rooms live in memory, so run **one** instance (move both to Redis before scaling out).

## 3. Website — Vercel

1. In the client repo, open `vercel.json` and replace `tourpro-api.onrender.com` in the `/sitemap.xml` rewrite with
   your API host. Commit and push.
2. Vercel → **Add New → Project** → import `Tour_Management_Client`. Vercel detects Vite
   (build `npm run build`, output `dist`).
3. **Environment Variables** → `VITE_API_URL` = `https://<api>/api/v1` (for Production and Preview).
4. Deploy and note the URL (e.g. `https://tourpro.vercel.app`).

## 4. Connect the two

1. Render → the API → **Environment**: set `FRONTEND_URL` and the three `SSL_COMMERZ_*_FRONTEND_URL` values to the
   real site URL. Save (Render redeploys).
2. Custom domain? Add it in Vercel, then use it everywhere `<site>` appears above.
3. Add `Sitemap: https://<site>/sitemap.xml` to the client's `public/robots.txt` and submit it in Google Search Console.

## 5. Check the live site

- [ ] Register, get the verification email, sign in, reload — you stay signed in.
- [ ] Sign in with Google.
- [ ] Book a tour with two travelers (co-traveler details), apply a promo code, pay with an SSLCommerz test card, get
      the confirmation email and download the invoice.
- [ ] Account → ID verification: upload NID photos and a selfie (camera works on HTTPS).
- [ ] Admin (super admin account): the notification bell updates live, Needs attention, approve the ID, refund a
      booking, reply from the Inbox, Activity log lists your actions.
- [ ] `https://<site>/sitemap.xml` lists the tours; `/terms` and `/privacy` open.

## Troubleshooting

| Symptom | Cause |
|---|---|
| Signed out after every reload | `FRONTEND_URL` doesn't exactly match the site URL, or the site isn't on HTTPS |
| `CORS` errors in the browser console | same as above — check for a trailing slash |
| Google sign-in returns to `/login?error=google` | callback URL missing from Google's authorized redirect URIs, or `GOOGLE_CALLBACK_URL` is wrong |
| "The payment gateway (SSLCommerz) is having problems" | the SSLCommerz API answered with an error; check the Render logs for the HTTP status |
| First request is very slow | the free Render plan was asleep |
| Build fails with `Could not find a declaration file for module 'express'` | `NODE_ENV=production` made npm skip devDependencies. `.npmrc` (`include=dev`) prevents this; keep it in the repo, or use the build command `npm ci --include=dev && npm run build` |
