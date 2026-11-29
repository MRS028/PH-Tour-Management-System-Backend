/* eslint-disable no-console */
import crypto from "crypto";
import bcryptjs from "bcryptjs";
import httpStatus from "http-status-codes";
import { model, Schema, Types } from "mongoose";
import { envVars } from "../../config/env";
import AppError from "../../errorHelpers/AppError";
import { emailLayout } from "../../utils/emailLayout";
import { sendEmail } from "../../utils/sendEmail";
import { User } from "../user/user.model";

const TOKEN_TTL_MINUTES = 30;
const COOLDOWN_SECONDS = 60;

/* ------------------------------- model ------------------------------- */

interface IPasswordReset {
  user: Types.ObjectId;
  tokenHash: string;
  expiresAt: Date;
  createdAt?: Date;
}

const passwordResetSchema = new Schema<IPasswordReset>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tokenHash: { type: String, required: true },
    // removed automatically by MongoDB once expired
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true, versionKey: false },
);

const PasswordReset = model<IPasswordReset>("PasswordReset", passwordResetSchema);

const hash = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

/* ------------------------------ service ------------------------------ */

/**
 * Emails a reset link. Always resolves the same way so the response never reveals
 * whether an account exists for the email.
 */
export const requestPasswordReset = async (email: string) => {
  const user = await User.findOne({ email: email.toLowerCase().trim(), isDeleted: { $ne: true } });
  if (!user || user.isActive === "BLOCKED") return;

  const recent = await PasswordReset.findOne({ user: user._id }).sort("-createdAt");
  if (recent?.createdAt && Date.now() - recent.createdAt.getTime() < COOLDOWN_SECONDS * 1000) return;

  const token = crypto.randomBytes(32).toString("hex");
  await PasswordReset.deleteMany({ user: user._id });
  await PasswordReset.create({
    user: user._id,
    tokenHash: hash(token),
    expiresAt: new Date(Date.now() + TOKEN_TTL_MINUTES * 60 * 1000),
  });

  const link = `${envVars.FRONTEND_URL}/reset-password?uid=${user._id}&token=${token}`;
  const content = emailLayout({
    badge: { text: "Password reset", color: "#6366F1" },
    title: "Reset your password",
    intro: `Hi ${user.name.split(" ")[0]}, we received a request to reset your TourPro password. The link below works for ${TOKEN_TTL_MINUTES} minutes.`,
    cta: { text: "Choose a new password", url: link },
    outro: "If you didn't ask for this, you can ignore this email — your password won't change.",
  });

  sendEmail({ to: user.email, subject: "Reset your TourPro password", ...content }).catch((e) =>
    console.error("Password reset email failed:", (e as Error).message),
  );
};

/** Checks the token and sets the new password. Also proves email ownership. */
export const resetPasswordWithToken = async (userId: string, token: string, newPassword: string) => {
  if (!Types.ObjectId.isValid(userId) || !/^[a-f0-9]{64}$/.test(token)) {
    throw new AppError(httpStatus.BAD_REQUEST, "This reset link is invalid", { code: "RESET_INVALID" });
  }
  if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,50}$/.test(newPassword ?? "")) {
    throw new AppError(httpStatus.BAD_REQUEST, "Password must be 8+ characters with an uppercase letter, a lowercase letter and a number");
  }

  const record = await PasswordReset.findOne({ user: userId, tokenHash: hash(token) });
  if (!record || record.expiresAt.getTime() < Date.now()) {
    throw new AppError(httpStatus.BAD_REQUEST, "This reset link has expired. Please request a new one.", { code: "RESET_INVALID" });
  }

  const user = await User.findById(userId);
  if (!user || user.isDeleted) throw new AppError(httpStatus.BAD_REQUEST, "This reset link is invalid", { code: "RESET_INVALID" });

  user.password = await bcryptjs.hash(newPassword, Number(envVars.BCRYPT_SALT_ROUNDS) || 10);
  user.isVerified = true; // they clicked a link sent to this inbox
  if (!user.auths?.some((a) => a.provider === "credentials")) {
    // Google-only accounts can now also sign in with email + password
    user.auths = [...(user.auths ?? []), { provider: "credentials", providerId: user.email }];
  }
  await user.save();
  await PasswordReset.deleteMany({ user: user._id }); // single use

  return { email: user.email };
};
