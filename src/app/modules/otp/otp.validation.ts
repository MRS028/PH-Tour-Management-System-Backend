import z from "zod";

export const sendOtpSchema = z.object({
  email: z.email({ message: "Invalid email address" }),
});

export const verifyOtpSchema = z.object({
  email: z.email({ message: "Invalid email address" }),
  otp: z.string().regex(/^\d{6}$/, { message: "The code must be 6 digits" }),
});
