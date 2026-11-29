import crypto from "crypto";
import httpStatus from "http-status-codes";
import AppError from "../../errorHelpers/AppError";
import { sendEmail } from "../../utils/sendEmail";
import { User } from "../user/user.model";
import { Otp } from "./otp.model";
import { verificationEmail } from "./otp.template";

const OTP_TTL_MINUTES = 10;
const RESEND_COOLDOWN_SECONDS = 60;
const MAX_ATTEMPTS = 5;

const hashCode = (code: string) => crypto.createHash("sha256").update(code).digest("hex");

/** Creates a fresh 6-digit code for the email (replacing any old one) and emails it. */
const sendVerificationOtp = async (email: string) => {
  const normalized = email.toLowerCase().trim();
  const user = await User.findOne({ email: normalized });

  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, "No account found with this email");
  }
  if (user.isVerified) {
    throw new AppError(httpStatus.BAD_REQUEST, "This email is already verified. Please log in.", { code: "ALREADY_VERIFIED" });
  }

  const existing = await Otp.findOne({ email: normalized });
  if (existing?.createdAt) {
    const secondsSince = (Date.now() - existing.createdAt.getTime()) / 1000;
    if (secondsSince < RESEND_COOLDOWN_SECONDS) {
      const wait = Math.ceil(RESEND_COOLDOWN_SECONDS - secondsSince);
      throw new AppError(httpStatus.TOO_MANY_REQUESTS, `Please wait ${wait}s before requesting a new code`);
    }
  }

  const code = crypto.randomInt(100000, 1000000).toString();
  await Otp.findOneAndDelete({ email: normalized });
  await Otp.create({
    email: normalized,
    codeHash: hashCode(code),
    expiresAt: new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000),
  });

  await sendEmail({ to: normalized, ...verificationEmail(user.name, code, OTP_TTL_MINUTES) });

  return { email: normalized, expiresInMinutes: OTP_TTL_MINUTES, resendAfterSeconds: RESEND_COOLDOWN_SECONDS };
};

/** Checks the code and marks the user as verified. */
const verifyOtp = async (email: string, code: string) => {
  const normalized = email.toLowerCase().trim();
  const otp = await Otp.findOne({ email: normalized });

  if (!otp || otp.expiresAt.getTime() < Date.now()) {
    throw new AppError(httpStatus.BAD_REQUEST, "This code has expired. Please request a new one.", { code: "OTP_EXPIRED" });
  }
  if (otp.attempts >= MAX_ATTEMPTS) {
    await otp.deleteOne();
    throw new AppError(httpStatus.TOO_MANY_REQUESTS, "Too many wrong attempts. Please request a new code.", { code: "OTP_EXPIRED" });
  }

  const matches = crypto.timingSafeEqual(Buffer.from(otp.codeHash, "hex"), Buffer.from(hashCode(code), "hex"));
  if (!matches) {
    otp.attempts += 1;
    await otp.save();
    const left = MAX_ATTEMPTS - otp.attempts;
    throw new AppError(httpStatus.BAD_REQUEST, `Incorrect code. ${left} ${left === 1 ? "attempt" : "attempts"} left.`, { code: "OTP_INVALID" });
  }

  await User.updateOne({ email: normalized }, { isVerified: true });
  await otp.deleteOne();
  return { email: normalized, verified: true };
};

export const OtpService = { sendVerificationOtp, verifyOtp };
