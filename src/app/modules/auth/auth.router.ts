import { NextFunction, Request, Response, Router } from "express";
import { AuthControllers } from "./auth.controller";
import { checkAuth } from "../../middlewares/checkAuth";
import { Role } from "../user/user.interface";
import passport from "passport";
import { envVars } from "../../config/env";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { requestPasswordReset, resetPasswordWithToken } from "./passwordReset";
import { emailLimiter, loginLimiter, verifyLimiter } from "../../middlewares/rateLimiter";

const router = Router();

router.post("/login", loginLimiter, AuthControllers.credentialsLogin);
router.post("/refresh-token", AuthControllers.getNewAccessToken);
router.post("/logout", AuthControllers.logout);
router.post(
  "/reset-password",
  verifyLimiter,
  checkAuth(...Object.values(Role)),
  AuthControllers.resetPassword
);

// forgot password: always 200 so the response never reveals whether an account exists
router.post(
  "/forgot-password",
  emailLimiter,
  catchAsync(async (req: Request, res: Response) => {
    const email = String(req.body?.email ?? "");
    if (/^\S+@\S+\.\S+$/.test(email)) await requestPasswordReset(email);
    sendResponse(res, { statusCode: 200, success: true, message: "If an account exists for this email, a reset link is on its way.", data: null });
  }),
);

// set a new password with the emailed token
router.post(
  "/set-new-password",
  verifyLimiter,
  catchAsync(async (req: Request, res: Response) => {
    const { userId, token, newPassword } = req.body ?? {};
    const data = await resetPasswordWithToken(String(userId ?? ""), String(token ?? ""), String(newPassword ?? ""));
    sendResponse(res, { statusCode: 200, success: true, message: "Password updated. You can now sign in.", data });
  }),
);

router.get(
  "/google",
  async (req: Request, res: Response, next: NextFunction) => {
    const redirectUrl = (req.query.redirect as string) || "/";
    passport.authenticate("google", {
      scope: ["profile", "email"],
      state: redirectUrl,
    })(req, res, next);
  }
);
router.get(
  "/google/callback",
  // no server session: the callback sets our own JWT cookies; failures go back to the website's login page
  passport.authenticate("google", { session: false, failureRedirect: `${envVars.FRONTEND_URL}/login?error=google` }),
  AuthControllers.googleCallback
);

export const AuthRoutes = router;
