import { model, Schema, Types } from "mongoose";

export const INQUIRY_TOPICS = ["Plan a new trip", "Existing booking", "Group or corporate tour", "Partnership", "Something else"] as const;
export const INQUIRY_STATUSES = ["new", "read", "replied", "archived"] as const;
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number];

export interface IInquiry {
  name: string;
  email: string;
  topic: (typeof INQUIRY_TOPICS)[number];
  message: string;
  status: InquiryStatus;
  /** set when the sender was signed in */
  user?: Types.ObjectId;
  reply?: { message: string; repliedAt: Date; by: Types.ObjectId };
  createdAt?: Date;
  updatedAt?: Date;
}

const inquirySchema = new Schema<IInquiry>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 200 },
    topic: { type: String, enum: INQUIRY_TOPICS, required: true },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    status: { type: String, enum: INQUIRY_STATUSES, default: "new", index: true },
    user: { type: Schema.Types.ObjectId, ref: "User" },
    reply: {
      message: { type: String, trim: true, maxlength: 3000 },
      repliedAt: { type: Date },
      by: { type: Schema.Types.ObjectId, ref: "User" },
    },
  },
  { timestamps: true, versionKey: false },
);

export const Inquiry = model<IInquiry>("Inquiry", inquirySchema);
