import { Request, Response } from "express";
import { ipKeyGenerator, rateLimit, type Options } from "express-rate-limit";
import { envVars } from "../config/env";

const MINUTE = 60 * 1000;

/** Same JSON shape as the global error handler, so the frontend shows the message as usual. */
const handler: Options["handler"] = (req: Request, res: Response, _next, options) => {
  const resetTime = (req as Request & { rateLimit?: { resetTime?: Date } }).rateLimit?.resetTime;
  const retryAfter = resetTime ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000)) : Math.ceil(options.windowMs / 1000);
  res.status(options.statusCode).json({
    success: false,
    message: `${typeof options.message === "string" ? options.message : "Too many requests."} Try again in ${wait(retryAfter)}.`,
    code: "RATE_LIMITED",
    retryAfter,
  });
};

const wait = (seconds: number) => (seconds < 60 ? `${seconds} seconds` : `${Math.ceil(seconds / 60)} minute${seconds > 60 ? "s" : ""}`);

const ip = (req: Request) => ipKeyGenerator(req.ip ?? "unknown");
const emailOf = (req: Request) => String(req.body?.email ?? "").toLowerCase().trim();

const limiter = (windowMs: number, limit: number, message: string, extra: Partial<Options> = {}) =>
  rateLimit({
    windowMs,
    limit,
    message,
    handler,
    standardHeaders: "draft-8", // RateLimit + RateLimit-Policy headers
    legacyHeaders: false,
    // keep automated tests and local hammering from tripping limits only when explicitly disabled
    skip: () => envVars.NODE_ENV === "test",
    ...extra,
  });

/** Whole API: generous, just stops floods/scrapers. */
export const apiLimiter = limiter(15 * MINUTE, 1000, "Too many requests from this network.");

/** Login: 10 failed attempts per email + IP every 15 minutes (successful logins don't count). */
export const loginLimiter = limiter(15 * MINUTE, 10, "Too many failed sign-in attempts. Reset your password or wait a bit.", {
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${ip(req)}:${emailOf(req)}`,
});

/** Anything that sends an email (OTP, password reset): 5 per email + IP every 15 minutes. */
export const emailLimiter = limiter(15 * MINUTE, 5, "Too many emails requested.", {
  keyGenerator: (req) => `${ip(req)}:${emailOf(req)}`,
});

/** Code / token checks (OTP verify, set new password): 10 per IP every 15 minutes. */
export const verifyLimiter = limiter(15 * MINUTE, 10, "Too many attempts.");

/** New accounts: 10 per IP per hour. */
export const registerLimiter = limiter(60 * MINUTE, 10, "Too many accounts created from this network.");

/** Contact form: 5 messages per IP per hour. */
export const inquiryLimiter = limiter(60 * MINUTE, 5, "You've sent several messages already. We'll reply soon.");

/** AI assistant: 20 messages per IP every 10 minutes (each one costs model tokens). */
export const assistantLimiter = limiter(10 * MINUTE, 20, "You're sending messages quickly.");

/** Promo code checks: 20 per IP every 10 minutes (stops guessing codes). */
export const couponLimiter = limiter(10 * MINUTE, 20, "Too many promo code attempts.");
