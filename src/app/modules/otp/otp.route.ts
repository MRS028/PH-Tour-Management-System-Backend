import { Router } from "express";
import { validateRequest } from "../../middlewares/validateRequest";
import { OtpController } from "./otp.controller";
import { sendOtpSchema, verifyOtpSchema } from "./otp.validation";

const router = Router();

// POST /api/v1/otp/send   { email }        → emails a fresh 6-digit code
router.post("/send", validateRequest(sendOtpSchema), OtpController.sendOtp);
// POST /api/v1/otp/verify { email, otp }   → marks the account as verified
router.post("/verify", validateRequest(verifyOtpSchema), OtpController.verifyOtp);

export const OtpRoutes = router;
