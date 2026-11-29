import crypto from "crypto";
import httpStatus from "http-status-codes";
import AppError from "../../errorHelpers/AppError";
import { envVars } from "../../config/env";
import { emailLayout } from "../../utils/emailLayout";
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

  const result = { email: normalized, expiresInMinutes: OTP_TTL_MINUTES, resendAfterSeconds: RESEND_COOLDOWN_SECONDS };

  // Same response whether or not the account exists or is already verified,
  // so this endpoint can't be used to find out who has an account.
  if (!user || user.isDeleted) return result;
  if (user.isVerified) {
    const content = emailLayout({
      badge: { text: "Already verified", color: "#16A34A" },
      title: "Your email is already verified",
      intro: `Hi ${user.name.split(" ")[0]}, someone asked for a verification code for this address, but your TourPro account is already verified. You can sign in right away.`,
      cta: { text: "Sign in", url: `${envVars.FRONTEND_URL}/login` },
      outro: "If you didn't request this, you can ignore this email.",
    });
    sendEmail({ to: normalized, subject: "Your TourPro email is already verified", ...content }).catch(() => undefined);
    return result;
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

  return result;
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
