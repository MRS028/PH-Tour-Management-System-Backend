import { Types } from "mongoose";

export enum Role {
    SUPER_ADMIN = "SUPER_ADMIN",
    USER = "USER",
    ADMIN = "ADMIN",
    GUIDE = "GUIDE"
}
export interface IAuthProvider {
    // id: string;
    provider: "google" | "facebook" | "twitter" | "github" | "credentials";
    providerId: string;
}
export enum isActive {
    ACTIVE = "ACTIVE",
    INACTIVE = "INACTIVE",
    BLOCKED = "BLOCKED"
}
export type IdentityStatus = "none" | "pending" | "approved" | "rejected";

/** A private image on Cloudinary (type "authenticated": never publicly reachable). */
export interface IPrivateImage {
  publicId: string;
  format: string;
}

/** NID + selfie check. The images and NID number are never returned with the user (select: false). */
export interface IIdentity {
  status: IdentityStatus;
  nidNumber?: string;
  nidFront?: IPrivateImage;
  nidBack?: IPrivateImage;
  selfie?: IPrivateImage;
  submittedAt?: Date;
  reviewedAt?: Date;
  reviewedBy?: Types.ObjectId;
  rejectionReason?: string;
}

export interface IUser {
    _id?: Types.ObjectId;
    name: string;
    email: string;
    password ?: string;
    phone ?: string;
    picture?: string;
    address?: string;
    isDeleted?: boolean;
    isActive?: isActive;
    isVerified?: boolean;
    notificationPrefs?: { muted: string[] };
    identity?: IIdentity;
    role : Role;
    auths: IAuthProvider[];
    bookings?: Types.ObjectId[];
    guides?: Types.ObjectId[];
    createdAt?: Date;
    updatedAt?: Date;

}