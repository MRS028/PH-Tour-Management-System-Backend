/* eslint-disable no-console */
import { NextFunction, Request, Response, Router } from "express";
import { JwtPayload } from "jsonwebtoken";
import { model, Schema, Types } from "mongoose";
import { checkAuth } from "../../middlewares/checkAuth";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { Role } from "../user/user.interface";

/* ------------------------------------ model ----------------------------------- */

interface IAudit {
  actor: Types.ObjectId;
  actorRole: string;
  method: string;
  path: string;
  action: string;
  /** a few safe fields from the request (never passwords, tokens or files) */
  details?: Record<string, unknown>;
  status: number;
  ip?: string;
  createdAt?: Date;
}

const auditSchema = new Schema<IAudit>(
  {
    actor: { type: Schema.Types.ObjectId, ref: "User", index: true },
    actorRole: String,
    method: String,
    path: { type: String, index: true },
    action: String,
    details: Schema.Types.Mixed,
    status: Number,
    ip: String,
    // kept for one year
    createdAt: { type: Date, default: Date.now, index: { expires: 60 * 60 * 24 * 365 } },
  },
  { versionKey: false },
);

export const AuditLog = model<IAudit>("AuditLog", auditSchema);

/* ---------------------------------- recorder ---------------------------------- */

const SAFE_FIELDS = ["status", "role", "isActive", "isVerified", "isDeleted", "active", "isPublic", "code", "title", "name", "amount", "reason", "decision", "guides", "verificationMode", "invoicePrefix", "type", "value"];
const SECRET = /pass|token|secret|otp|card|nid|file/i;

/** Human-readable label from method + path, e.g. "PATCH /booking/:id/status" → "update booking status". */
const describe = (method: string, path: string) => {
  const parts = path.replace(/^\/api\/v1\//, "").split("/").filter((p) => p && !/^[0-9a-f]{24}$/i.test(p));
  const verb = { POST: "create", PATCH: "update", PUT: "set", DELETE: "delete" }[method] ?? method.toLowerCase();
  return `${verb} ${parts.join(" ")}`.trim();
};

/**
 * After every successful POST/PATCH/PUT/DELETE by an admin or super admin, writes one audit entry.
 * Runs on 'finish', so it never slows down or breaks the request.
 */
export const auditAdminActions = (req: Request, res: Response, next: NextFunction) => {
  if (req.method === "GET" || req.method === "OPTIONS" || req.method === "HEAD") return next();
  res.on("finish", () => {
    const user = req.user as JwtPayload | undefined;
    if (!user || (user.role !== Role.ADMIN && user.role !== Role.SUPER_ADMIN) || res.statusCode >= 400) return;
    const body = (req.body && typeof req.body === "object" ? req.body : {}) as Record<string, unknown>;
    const details: Record<string, unknown> = {};
    for (const k of SAFE_FIELDS) if (k in body && !SECRET.test(k)) details[k] = typeof body[k] === "string" ? String(body[k]).slice(0, 120) : body[k];
    const target = req.originalUrl.split("?")[0].match(/[0-9a-f]{24}/i)?.[0];
    if (target) details.target = target;
    AuditLog.create({
      actor: user.id,
      actorRole: user.role,
      method: req.method,
      path: req.originalUrl.split("?")[0],
      action: describe(req.method, req.originalUrl.split("?")[0]),
      details,
      status: res.statusCode,
      ip: req.ip,
    }).catch((e) => console.error("Audit log failed:", (e as Error).message));
  });
  next();
};

/* ----------------------------------- route ------------------------------------ */

export const AuditRoutes = Router();

// GET /audit?page=&limit=&actor= → admin activity, newest first (super admin only)
AuditRoutes.get(
  "/",
  checkAuth(Role.SUPER_ADMIN),
  catchAsync(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
    const filter = typeof req.query.actor === "string" && Types.ObjectId.isValid(req.query.actor) ? { actor: req.query.actor } : {};
    const [items, total] = await Promise.all([
      AuditLog.find(filter).sort("-createdAt").skip((page - 1) * limit).limit(limit).populate("actor", "name email role"),
      AuditLog.countDocuments(filter),
    ]);
    const meta = { page, limit, total, totalPage: Math.ceil(total / limit) };
    sendResponse(res, { statusCode: 200, success: true, message: "Activity log", data: items, meta });
  }),
);
