import { model, Schema, Types } from "mongoose";

export const NOTIFICATION_TYPES = [
  "booking_created",
  "booking_paid",
  "booking_payment_failed",
  "booking_cancelled",
  "booking_confirmed",
  "booking_completed",
  "user_registered",
  "review_created",
  "inquiry_created",
  "guide_assigned",
  "booking_refunded",
  "identity_submitted",
  "identity_reviewed",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface INotification {
  recipient: Types.ObjectId;
  type: NotificationType;
  title: string;
  message: string;
  /** frontend path to open, e.g. /account/bookings */
  link?: string;
  read: boolean;
  createdAt?: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    recipient: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    link: { type: String },
    read: { type: Boolean, default: false },
  },
  { timestamps: true, versionKey: false },
);

// newest-first listing per user; old notifications expire after 90 days
notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

export const Notification = model<INotification>("Notification", notificationSchema);
