import { model, Schema, Types } from "mongoose";

export const COUPON_TYPES = ["percent", "fixed"] as const;
export type CouponType = (typeof COUPON_TYPES)[number];

export interface ICoupon {
  /** what travelers type, stored upper-case */
  code: string;
  title: string;
  description?: string;
  type: CouponType;
  /** percent (1–90) or a fixed BDT amount off the booking */
  value: number;
  /** cap for percent coupons, in BDT */
  maxDiscount?: number;
  /** minimum booking total before the discount, in BDT */
  minSpend?: number;
  startsAt?: Date;
  endsAt?: Date;
  /** total redemptions across all travelers */
  usageLimit?: number;
  /** redemptions per traveler (default 1) */
  perUserLimit: number;
  /** empty = every tour */
  tours: Types.ObjectId[];
  divisions: Types.ObjectId[];
  /** shown on the public Offers page; private codes still work when typed */
  isPublic: boolean;
  active: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

const couponSchema = new Schema<ICoupon>(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, match: /^[A-Z0-9-]{3,20}$/ },
    title: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 300 },
    type: { type: String, enum: COUPON_TYPES, required: true },
    value: { type: Number, required: true, min: 1 },
    maxDiscount: { type: Number, min: 1 },
    minSpend: { type: Number, min: 0 },
    startsAt: { type: Date },
    endsAt: { type: Date },
    usageLimit: { type: Number, min: 1 },
    perUserLimit: { type: Number, min: 1, default: 1 },
    tours: [{ type: Schema.Types.ObjectId, ref: "Tour" }],
    divisions: [{ type: Schema.Types.ObjectId, ref: "Division" }],
    isPublic: { type: Boolean, default: true },
    active: { type: Boolean, default: true, index: true },
  },
  { timestamps: true, versionKey: false },
);

export const Coupon = model<ICoupon>("Coupon", couponSchema);
