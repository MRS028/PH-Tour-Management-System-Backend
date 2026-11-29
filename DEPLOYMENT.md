# Deploying TourPro

The API (this repo) and the website (`Tour_Management_Client`) deploy separately:

| Part | Suggested host | Config in repo |
|---|---|---|
| API (Express + Socket.IO) | Render web service (or Railway) | `render.yaml` |
| Website (Vite + React) | Vercel | `vercel.json` in the client repo |
| Database | MongoDB Atlas | `DB_URL` |

## 1. Database — MongoDB Atlas
1. Create a free cluster and a database user.
2. Network access: allow `0.0.0.0/0` (Render's outbound IPs change), or Render's static IPs on paid plans.
3. Copy the connection string into `DB_URL`.
4. Optional: seed tours once from your machine with `npm run seed:tours` pointing at the Atlas `DB_URL`.

## 2. API — Render
1. New → Blueprint → pick this repo. Render reads `render.yaml`, generates the JWT/session secrets and asks for the rest.
2. Fill the values listed in `.env.example`. For production:
   - `NODE_ENV=production` (already set) — turns on `Secure; SameSite=None` cookies and trusts Render's proxy for client IPs.
   - `FRONTEND_URL=https://<your-site>.vercel.app` — CORS only allows this origin in production.
   - SSLCommerz backend URLs → `https://<api>.onrender.com/api/v1/payment/success|fail|cancel`, frontend URLs → `https://<site>/payment/success|fail|cancel`.
   - `SSL_COMMERZ_IPN_URL=https://<api>.onrender.com/api/v1/payment/ipn` (also set it in the SSLCommerz merchant panel).
   - For real payments switch `SSL_COMMERZ_PAYMNET_API` / `SSL_COMMERZ_VALIDATION_API` to the live `securepay.sslcommerz.com` URLs and the live store credentials.
   - `GOOGLE_CALLBACK_URL=https://<api>.onrender.com/api/v1/auth/google/callback`, and add it to the Google OAuth client's authorized redirect URIs.
3. Deploy. `npm run build` compiles to `dist/`, `npm start` runs `node dist/server.js`. Health check: `GET /`.

Notes:
- The free Render plan sleeps when idle; the first request after a while is slow, and the hourly booking job only runs while the service is awake. A paid instance keeps it running.
- Rate limits and Socket.IO rooms live in memory, so run **one** instance (or move both to Redis before scaling out).

## 3. Website — Vercel
1. Import the client repo. Framework: Vite. Build `npm run build`, output `dist`.
2. Environment variable: `VITE_API_URL=https://<api>.onrender.com/api/v1`.
3. `vercel.json` sends every route to `index.html` (client-side routing) and proxies `/sitemap.xml` to the API — replace the API host in it with yours.
4. After the first deploy, put the live site URL into the API's `FRONTEND_URL` and redeploy the API.
5. Add `Sitemap: https://<your-site>/sitemap.xml` to `public/robots.txt` and submit it in Google Search Console.

## 4. Smoke test after deploying
- Open the site, register, receive the verification email, sign in (cookies must survive a page reload).
- Book a tour, pay with an SSLCommerz sandbox card, get the confirmation email with the invoice.
- Admin: notification bell updates live, refund from the booking panel, reply from the inbox.
- `https://<site>/sitemap.xml` lists the tours.
