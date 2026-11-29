/* eslint-disable no-console */
import httpStatus from "http-status-codes";
import AppError from "../../errorHelpers/AppError";
import { emitToUser } from "../../config/socket";
import { User } from "../user/user.model";
import { Role } from "../user/user.interface";
import { Notification, NOTIFICATION_TYPES, type NotificationType } from "./notification.model";

export interface NotificationInput {
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
}

/** Saves one notification per recipient and pushes it live over Socket.IO. */
const notifyUsers = async (userIds: string[], input: NotificationInput) => {
  const wanted = [...new Set(userIds.filter(Boolean))];
  if (!wanted.length) return;
  // respect each recipient's notification settings
  const unique = (await User.find({ _id: { $in: wanted }, "notificationPrefs.muted": { $ne: input.type } }).select("_id")).map((u) => String(u._id));
  if (!unique.length) return;
  const docs = await Notification.insertMany(unique.map((recipient) => ({ ...input, recipient })));
  docs.forEach((doc) => emitToUser(String(doc.recipient), "notification", doc.toObject()));
};

/** Every active admin and super admin. */
const notifyAdmins = async (input: NotificationInput, exceptUserId?: string) => {
  const admins = await User.find({ role: { $in: [Role.ADMIN, Role.SUPER_ADMIN] }, isDeleted: { $ne: true } }).select("_id");
  await notifyUsers(
    admins.map((a) => String(a._id)).filter((id) => id !== exceptUserId),
    input,
  );
};

/** Fire-and-forget wrapper so notifications never break the main request. */
const safe = (promise: Promise<unknown>, label: string) => {
  promise.catch((error) => console.error(`Notification (${label}) failed:`, (error as Error).message));
};

const getMyNotifications = async (userId: string, page = 1, limit = 20) => {
  const filter = { recipient: userId };
  const [data, total, unread] = await Promise.all([
    Notification.find(filter).sort("-createdAt").skip((page - 1) * limit).limit(limit),
    Notification.countDocuments(filter),
    Notification.countDocuments({ ...filter, read: false }),
  ]);
  return { data, meta: { page, limit, total, totalPage: Math.ceil(total / limit) }, unread };
};

const markRead = async (userId: string, id: string) => {
  const updated = await Notification.findOneAndUpdate({ _id: id, recipient: userId }, { read: true }, { new: true });
  if (!updated) throw new AppError(httpStatus.NOT_FOUND, "Notification not found");
  return updated;
};

const markAllRead = async (userId: string) => {
  const { modifiedCount } = await Notification.updateMany({ recipient: userId, read: false }, { read: true });
  return { updated: modifiedCount };
};

const getPreferences = async (userId: string) => {
  const u = await User.findById(userId).select("notificationPrefs role");
  return { muted: (u as unknown as { notificationPrefs?: { muted?: string[] } })?.notificationPrefs?.muted ?? [], types: NOTIFICATION_TYPES };
};

const setPreferences = async (userId: string, muted: unknown) => {
  if (!Array.isArray(muted) || muted.some((t) => !NOTIFICATION_TYPES.includes(t))) {
    throw new AppError(httpStatus.BAD_REQUEST, `muted must be a list of: ${NOTIFICATION_TYPES.join(", ")}`);
  }
  await User.updateOne({ _id: userId }, { $set: { "notificationPrefs.muted": [...new Set(muted)] } });
  return getPreferences(userId);
};

export const NotificationService = { notifyUsers, notifyAdmins, safe, getMyNotifications, markRead, markAllRead, getPreferences, setPreferences };
