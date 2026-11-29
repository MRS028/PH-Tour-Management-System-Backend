import express, { Request, Response } from "express";
import cors from "cors";
import { router } from "./app/routes";
import "./app/config/passport";
import { globalErrorHandlers } from "./app/middlewares/globalErrorHandlers";
import notfound from "./app/middlewares/notfound";
import cookieParser from "cookie-parser";
import morgan from "morgan";
import passport from "passport";
import expressSession from "express-session";
import { envVars } from "./app/config/env";
import helmet from "helmet";
import { apiLimiter } from "./app/middlewares/rateLimiter";
import { sanitizeInput } from "./app/middlewares/sanitize";
import { auditAdminActions } from "./app/modules/audit/audit";
import { SitemapRoutes } from "./app/modules/seo/sitemap.route";

const app = express();

// behind Render/Railway/Vercel the client IP comes from X-Forwarded-For (needed for rate limiting)
if (envVars.NODE_ENV === "production") app.set("trust proxy", 1);

app.use(
  helmet({
    // invoices and other API files may be opened from the frontend origin
    crossOriginResourcePolicy: { policy: "cross-origin" },
  }),
);
app.use(
  expressSession({
    secret: envVars.EXPRESS_SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
  })
);

app.use(passport.initialize());
app.use(passport.session());
app.use(cookieParser());
app.use(express.json({ limit: "1mb" }));
app.use(
  cors({
    // production: only FRONTEND_URL. development: also any localhost port (Vite may pick 3000, 3001, 5173…)
    origin: (origin, callback) => {
      const allowed =
        !origin ||
        origin === envVars.FRONTEND_URL ||
        (envVars.NODE_ENV === "development" && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin));
      callback(null, allowed);
    },
    credentials: true,
  })
);
app.use(morgan("dev"));
app.use(express.urlencoded({ extended: true }));
// no MongoDB operators ($gt, $where…) or prototype keys from request bodies
app.use(sanitizeInput);

// every successful admin change is written to the audit log
app.use("/api/v1", apiLimiter, auditAdminActions, router);
// served at the root so the frontend host can proxy /sitemap.xml to it
app.use(SitemapRoutes);

app.get("/", (req: Request, res: Response) => {
  res.status(200).json({
    message: "Welcom to Tour management system backend",
  });
});

app.use(notfound);
app.use(globalErrorHandlers);

export default app;
