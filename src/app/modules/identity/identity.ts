/* eslint-disable no-console */
import { Request, Response, Router } from "express";
import httpStatus from "http-status-codes";
import { JwtPayload } from "jsonwebtoken";
import multer from "multer";
import { Types } from "mongoose";
import { cloudinaryUpload } from "../../config/cloudinary.config";
import { envVars } from "../../config/env";
import AppError from "../../errorHelpers/AppError";
import { checkAuth } from "../../middlewares/checkAuth";
import { catchAsync } from "../../utils/catchAsync";
import { emailLayout } from "../../utils/emailLayout";
import { sendEmail } from "../../utils/sendEmail";
import { sendResponse } from "../../utils/sendResponse";
import { AuditLog } from "../audit/audit";
import { NotificationService } from "../notification/notification.service";
import { getSettings } from "../settings/settings.service";
import { IdentityStatus, IPrivateImage, Role } from "../user/user.interface";
import { User } from "../user/user.model";

/*
 * ID verification (KYC): a traveler uploads both sides of their NID and a selfie. The images go to
 * Cloudinary as "authenticated" assets, so they have no public URL; admins see them through links
 * that expire after 10 minutes, and every viewing is written to the audit log.
 */

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const FILES = ["nidFront", "nidBack", "selfie"] as const;
const NID = /^(\d{10}|\d{13}|\d{17})$/; // smart card, old 13-digit, or 17-digit with birth year

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 3 },
  fileFilter: (_req, file, cb) => {
    if (IMAGE_TYPES.includes(file.mimetype) && (FILES as readonly string[]).includes(file.fieldname)) cb(null, true);
    else cb(new AppError(httpStatus.BAD_REQUEST, "Upload JPEG, PNG or WebP photos of your NID (front and back) and a selfie"));
  },
}).fields(FILES.map((name) => ({ name, maxCount: 1 })));

const uploadPrivate = (file: Express.Multer.File, userId: string, kind: string) =>
  new Promise<IPrivateImage>((resolve, reject) => {
    cloudinaryUpload.uploader
      .upload_stream(
        { type: "authenticated", folder: `${envVars.CLOUDINARY_FOLDER || "tourpro"}/identity/${userId}`, public_id: `${kind}-${Date.now()}`, resource_type: "image" },
        (error, result) => (error || !result ? reject(error ?? new Error("Upload failed")) : resolve({ publicId: result.public_id, format: result.format })),
      )
      .end(file.buffer);
  });

const removePrivate = (images: (IPrivateImage | undefined)[]) =>
  Promise.all(
    images.filter(Boolean).map((img) =>
      cloudinaryUpload.uploader.destroy((img as IPrivateImage).publicId, { type: "authenticated", resource_type: "image" }).catch(() => undefined),
    ),
  );

/** A download link for a private image that stops working after 10 minutes. */
const tempUrl = (img?: IPrivateImage) =>
  img?.publicId
    ? cloudinaryUpload.utils.private_download_url(img.publicId, img.format || "jpg", { type: "authenticated", expires_at: Math.floor(Date.now() / 1000) + 600 })
    : null;

const maskNid = (nid?: string) => (nid ? `${"•".repeat(Math.max(0, nid.length - 4))}${nid.slice(-4)}` : undefined);

/* ---------------------------------- service ---------------------------------- */

const myStatus = async (userId: string) => {
  const [user, { verification }] = await Promise.all([User.findById(userId).select("+identity.nidNumber"), getSettings()]);
  const id = user?.identity;
  return {
    mode: verification.mode,
    status: (id?.status ?? "none") as IdentityStatus,
    nidNumber: maskNid(id?.nidNumber),
    submittedAt: id?.submittedAt,
    reviewedAt: id?.reviewedAt,
    rejectionReason: id?.status === "rejected" ? id.rejectionReason : undefined,
  };
};

const submit = async (userId: string, nidNumber: unknown, files: Record<string, Express.Multer.File[]> | undefined) => {
  const { verification } = await getSettings();
  if (verification.mode === "off") throw new AppError(httpStatus.BAD_REQUEST, "ID verification is not in use right now");

  const nid = String(nidNumber ?? "").replace(/\s|-/g, "");
  if (!NID.test(nid)) throw new AppError(httpStatus.BAD_REQUEST, "Enter your NID number (10, 13 or 17 digits)");
  const missing = FILES.filter((k) => !files?.[k]?.[0]);
  if (missing.length) {
    const names = { nidFront: "NID front", nidBack: "NID back", selfie: "selfie" };
    throw new AppError(httpStatus.BAD_REQUEST, `Please add: ${missing.map((k) => names[k]).join(", ")}`);
  }

  const user = await User.findById(userId).select("+identity.nidFront +identity.nidBack +identity.selfie");
  if (!user) throw new AppError(httpStatus.NOT_FOUND, "User not found");
  if (user.identity?.status === "pending") throw new AppError(httpStatus.CONFLICT, "Your ID is already waiting for review");
  if (user.identity?.status === "approved") throw new AppError(httpStatus.CONFLICT, "Your ID is already verified");

  // the same NID can't verify two accounts
  const taken = await User.exists({ _id: { $ne: userId }, "identity.nidNumber": nid, "identity.status": { $in: ["pending", "approved"] } });
  if (taken) throw new AppError(httpStatus.CONFLICT, "This NID is already linked to another account. Please contact us.");

  const [nidFront, nidBack, selfie] = await Promise.all(FILES.map((k) => uploadPrivate((files as Record<string, Express.Multer.File[]>)[k][0], userId, k))).catch((e) => {
    console.error("Identity upload failed:", (e as Error).message);
    throw new AppError(httpStatus.BAD_GATEWAY, "Couldn't upload your photos. Please try again.");
  });
  const old = user.identity;

  await User.updateOne(
    { _id: userId },
    { $set: { identity: { status: "pending", nidNumber: nid, nidFront, nidBack, selfie, submittedAt: new Date() } } },
  );
  if (old?.status === "rejected") void removePrivate([old.nidFront, old.nidBack, old.selfie]);

  NotificationService.safe(
    NotificationService.notifyAdmins({
      type: "identity_submitted",
      title: "ID waiting for review",
      message: `${user.name} sent their NID and selfie for verification.`,
      link: "/dashboard/verifications",
    }),
    "identity_submitted",
  );
  return myStatus(userId);
};

const list = async (status: string, page: number, limit: number) => {
  const filter = { "identity.status": ["pending", "approved", "rejected"].includes(status) ? status : "pending" };
  const [items, total] = await Promise.all([
    User.find(filter)
      .select("name email phone picture role identity.status identity.submittedAt identity.reviewedAt identity.rejectionReason identity.reviewedBy")
      .populate("identity.reviewedBy", "name")
      .sort(filter["identity.status"] === "pending" ? "identity.submittedAt" : "-identity.reviewedAt")
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);
  const counts = await User.aggregate<{ _id: string; n: number }>([
    { $match: { "identity.status": { $in: ["pending", "approved", "rejected"] } } },
    { $group: { _id: "$identity.status", n: { $sum: 1 } } },
  ]);
  return { items, meta: { page, limit, total, totalPage: Math.ceil(total / limit), counts: Object.fromEntries(counts.map((c) => [c._id, c.n])) } };
};

const detail = async (userId: string, viewer: JwtPayload, ip?: string) => {
  if (!Types.ObjectId.isValid(userId)) throw new AppError(httpStatus.BAD_REQUEST, "Invalid user id");
  const user = await User.findById(userId)
    .select("+identity.nidNumber +identity.nidFront +identity.nidBack +identity.selfie")
    .populate("identity.reviewedBy", "name")
    .lean();
  if (!user || !user.identity || user.identity.status === "none") throw new AppError(httpStatus.NOT_FOUND, "No ID submitted for this user");

  // looking at someone's ID documents is recorded like any other admin action
  AuditLog.create({ actor: viewer.id, actorRole: viewer.role, method: "GET", path: `/api/v1/identity/${userId}`, action: "view identity documents", details: { target: userId }, status: 200, ip }).catch(() => undefined);

  const { nidFront, nidBack, selfie, ...identity } = user.identity;
  return {
    user: { _id: user._id, name: user.name, email: user.email, phone: user.phone, address: user.address, picture: user.picture, createdAt: (user as { createdAt?: Date }).createdAt },
    identity,
    images: { nidFront: tempUrl(nidFront), nidBack: tempUrl(nidBack), selfie: tempUrl(selfie) },
    expiresInSeconds: 600,
  };
};

const review = async (userId: string, decision: unknown, reason: unknown, reviewerId: string) => {
  if (decision !== "approve" && decision !== "reject") throw new AppError(httpStatus.BAD_REQUEST, "decision must be approve or reject");
  const why = String(reason ?? "").trim().slice(0, 300);
  if (decision === "reject" && why.length < 5) throw new AppError(httpStatus.BAD_REQUEST, "Tell the traveler why (at least a few words) so they can fix it");

  const user = await User.findById(userId).select("name email identity");
  if (!user?.identity || user.identity.status !== "pending") throw new AppError(httpStatus.BAD_REQUEST, "This ID isn't waiting for review");

  const approved = decision === "approve";
  await User.updateOne(
    { _id: userId },
    {
      $set: {
        "identity.status": approved ? "approved" : "rejected",
        "identity.reviewedAt": new Date(),
        "identity.reviewedBy": reviewerId,
        "identity.rejectionReason": approved ? undefined : why,
      },
    },
  );

  NotificationService.safe(
    NotificationService.notifyUsers([userId], {
      type: "identity_reviewed",
      title: approved ? "Your ID is verified" : "We couldn't verify your ID",
      message: approved ? "Thanks! Your account now shows as verified." : `Reason: ${why}. Please upload new photos.`,
      link: "/account/verification",
    }),
    "identity_reviewed",
  );

  const first = user.name.split(" ")[0];
  const content = emailLayout({
    badge: approved ? { text: "Verified", color: "#059669" } : { text: "Action needed", color: "#D97706" },
    title: approved ? "Your ID is verified" : "Please send your ID again",
    intro: approved
      ? `Hi ${first}, we've checked your NID and selfie — your TourPro account is now verified.`
      : `Hi ${first}, we couldn't verify your ID this time.\n\nReason: ${why}`,
    cta: { text: approved ? "Find a tour" : "Upload new photos", url: `${envVars.FRONTEND_URL}${approved ? "/tours" : "/account/verification"}` },
    outro: "Your documents are stored privately and only seen by our verification team.",
  });
  sendEmail({ to: user.email, subject: approved ? "Your ID is verified ✔" : "Action needed: ID verification", ...content }).catch((e) =>
    console.error("Identity email failed:", (e as Error).message),
  );

  return { status: approved ? "approved" : "rejected" };
};

/* ----------------------------------- routes ---------------------------------- */

export const IdentityRoutes = Router();
const admins = checkAuth(Role.ADMIN, Role.SUPER_ADMIN);
const me = (req: Request) => (req.user as JwtPayload).id as string;

// GET /identity/me → my verification status and the current mode
IdentityRoutes.get(
  "/me",
  checkAuth(...Object.values(Role)),
  catchAsync(async (req: Request, res: Response) => sendResponse(res, { statusCode: 200, success: true, message: "Verification status", data: await myStatus(me(req)) })),
);

// POST /identity (multipart: nidFront, nidBack, selfie + nidNumber) → send for review
IdentityRoutes.post(
  "/",
  checkAuth(...Object.values(Role)),
  (req, res, next) => upload(req, res, (err) => next(err instanceof multer.MulterError ? new AppError(httpStatus.BAD_REQUEST, err.code === "LIMIT_FILE_SIZE" ? "Each photo must be under 5 MB" : err.message) : err)),
  catchAsync(async (req: Request, res: Response) => {
    const data = await submit(me(req), req.body?.nidNumber, req.files as Record<string, Express.Multer.File[]>);
    sendResponse(res, { statusCode: 201, success: true, message: "Sent for review", data });
  }),
);

// GET /identity?status=pending|approved|rejected&page= → review queue (admin)
IdentityRoutes.get(
  "/",
  admins,
  catchAsync(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const { items, meta } = await list(String(req.query.status ?? "pending"), page, limit);
    sendResponse(res, { statusCode: 200, success: true, message: "ID verifications", data: items, meta });
  }),
);

// GET /identity/:userId → documents with 10-minute links (admin, audited)
IdentityRoutes.get(
  "/:userId",
  admins,
  catchAsync(async (req: Request, res: Response) =>
    sendResponse(res, { statusCode: 200, success: true, message: "ID documents", data: await detail(req.params.userId, req.user as JwtPayload, req.ip) }),
  ),
);

// PATCH /identity/:userId/review { decision: approve | reject, reason? } (admin)
IdentityRoutes.patch(
  "/:userId/review",
  admins,
  catchAsync(async (req: Request, res: Response) => {
    const data = await review(req.params.userId, req.body?.decision, req.body?.reason, me(req));
    sendResponse(res, { statusCode: 200, success: true, message: data.status === "approved" ? "ID approved" : "ID rejected", data });
  }),
);
