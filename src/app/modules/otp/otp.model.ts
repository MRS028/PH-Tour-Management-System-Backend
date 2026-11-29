import { model, Schema } from "mongoose";

export interface IOtp {
  email: string;
  /** sha256 of the code — the plain code is never stored */
  codeHash: string;
  attempts: number;
  expiresAt: Date;
  createdAt?: Date;
}

const otpSchema = new Schema<IOtp>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    // MongoDB removes the document automatically once it expires
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true, versionKey: false },
);

export const Otp = model<IOtp>("Otp", otpSchema);
