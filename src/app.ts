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

const app = express();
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
app.use(express.json());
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

app.use("/api/v1", router);

app.get("/", (req: Request, res: Response) => {
  res.status(200).json({
    message: "Welcom to Tour management system backend",
  });
});

app.use(notfound);
app.use(globalErrorHandlers);

export default app;
