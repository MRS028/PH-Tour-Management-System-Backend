import { model, Schema } from "mongoose";
import { IAuthProvider, isActive, IUser, Role } from "./user.interface";

const authproviderSchema = new Schema<IAuthProvider>(
  {
    provider: { type: String, required: true },
    providerId: { type: String, required: true },
  },
  { versionKey: false, _id: false }
);

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true },
    email: { type: String, required: true , unique:true},
    password: { type: String },
    role: {
      type: String,
      enum: Object.values(Role),
      default: Role.USER,
    },
    phone: { type: String },
    picture: { type: String },
    address: { type: String },
    isDeleted: { type: Boolean, default: false },
    isActive: {
      type: String,
      enum: Object.values(isActive),
      default: isActive.ACTIVE,
    },
    isVerified: { type: Boolean, default: false },
    // notification types this user has switched off (in-app + live)
    notificationPrefs: { muted: { type: [String], default: [] } },
    identity: {
      status: { type: String, enum: ["none", "pending", "approved", "rejected"], default: "none" },
      nidNumber: { type: String, select: false },
      nidFront: { type: { _id: false, publicId: String, format: String }, select: false },
      nidBack: { type: { _id: false, publicId: String, format: String }, select: false },
      selfie: { type: { _id: false, publicId: String, format: String }, select: false },
      submittedAt: Date,
      reviewedAt: Date,
      reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
      rejectionReason: String,
    },
    auths: [authproviderSchema],
    // bookings: [{ type: Schema.Types.ObjectId, ref: "Booking" }],
    // guides: [{ type: Schema.Types.ObjectId, ref: "Guide" }],
  },
  {
    timestamps: true,
    versionKey: false,
  }
);
export const User = model<IUser>("User", userSchema);
