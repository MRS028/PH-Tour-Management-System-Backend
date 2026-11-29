import { Router } from "express";
import { validateRequest } from "../../middlewares/validateRequest";
import { OtpController } from "./otp.controller";
import { sendOtpSchema, verifyOtpSchema } from "./otp.validation";
import { emailLimiter, verifyLimiter } from "../../middlewares/rateLimiter";

const router = Router();

// POST /api/v1/otp/send   { email }        → emails a fresh 6-digit code
router.post("/send", emailLimiter, validateRequest(sendOtpSchema), OtpController.sendOtp);
// POST /api/v1/otp/verify { email, otp }   → marks the account as verified
router.post("/verify", verifyLimiter, validateRequest(verifyOtpSchema), OtpController.verifyOtp);

export const OtpRoutes = router;
