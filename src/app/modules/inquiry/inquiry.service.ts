import httpStatus from "http-status-codes";
import { Types } from "mongoose";
import AppError from "../../errorHelpers/AppError";
import { emailLayout } from "../../utils/emailLayout";
import { sendEmail } from "../../utils/sendEmail";
import { NotificationService } from "../notification/notification.service";
import { IInquiry, Inquiry, INQUIRY_STATUSES, INQUIRY_TOPICS, InquiryStatus } from "./inquiry.model";

const createInquiry = async (payload: Record<string, unknown>, userId?: string) => {
  const name = String(payload.name ?? "").trim();
  const email = String(payload.email ?? "").trim().toLowerCase();
  const topic = String(payload.topic ?? "");
  const message = String(payload.message ?? "").trim();

  if (name.length < 2 || name.length > 100) throw new AppError(httpStatus.BAD_REQUEST, "Please enter your name");
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new AppError(httpStatus.BAD_REQUEST, "Please enter a valid email address");
  if (!INQUIRY_TOPICS.includes(topic as IInquiry["topic"])) throw new AppError(httpStatus.BAD_REQUEST, "Please choose a topic");
  if (message.length < 20 || message.length > 2000) throw new AppError(httpStatus.BAD_REQUEST, "Message must be 20–2000 characters");

  const inquiry = await Inquiry.create({ name, email, topic, message, user: userId && Types.ObjectId.isValid(userId) ? userId : undefined });

  NotificationService.safe(
    NotificationService.notifyAdmins({
      type: "inquiry_created",
      title: `New message: ${topic}`,
      message: `${name} wrote: "${message.slice(0, 80)}${message.length > 80 ? "…" : ""}"`,
      link: "/admin/inbox",
    }),
    "inquiry_created",
  );

  return { _id: inquiry._id, createdAt: inquiry.createdAt };
};

const getInquiries = async (query: Record<string, string>) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const filter: Record<string, unknown> = {};
  if (query.status && INQUIRY_STATUSES.includes(query.status as InquiryStatus)) filter.status = query.status;
  else filter.status = { $ne: "archived" }; // inbox hides archived unless asked for
  if (query.searchTerm) {
    const rx = { $regex: query.searchTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    filter.$or = [{ name: rx }, { email: rx }, { message: rx }];
  }

  const [data, total, counts] = await Promise.all([
    Inquiry.find(filter).sort("-createdAt").skip((page - 1) * limit).limit(limit).populate("reply.by", "name"),
    Inquiry.countDocuments(filter),
    Inquiry.aggregate<{ _id: InquiryStatus; count: number }>([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
  ]);
  const byStatus = Object.fromEntries(INQUIRY_STATUSES.map((s) => [s, counts.find((c) => c._id === s)?.count ?? 0]));
  return { data, byStatus, meta: { page, limit, total, totalPage: Math.ceil(total / limit) } };
};

const setStatus = async (id: string, status: string) => {
  if (!INQUIRY_STATUSES.includes(status as InquiryStatus)) throw new AppError(httpStatus.BAD_REQUEST, "Invalid status");
  const inquiry = await Inquiry.findByIdAndUpdate(id, { status }, { new: true });
  if (!inquiry) throw new AppError(httpStatus.NOT_FOUND, "Message not found");
  return inquiry;
};

/** Emails the reply to the sender and stores it on the inquiry. */
const replyToInquiry = async (id: string, adminId: string, reply: string) => {
  const text = String(reply ?? "").trim();
  if (text.length < 5 || text.length > 3000) throw new AppError(httpStatus.BAD_REQUEST, "Reply must be 5–3000 characters");
  const inquiry = await Inquiry.findById(id);
  if (!inquiry) throw new AppError(httpStatus.NOT_FOUND, "Message not found");

  const content = emailLayout({
    badge: { text: "Reply from TourPro", color: "#6366F1" },
    title: `Re: ${inquiry.topic}`,
    intro: `Hi ${inquiry.name.split(" ")[0]}, thanks for getting in touch.\n\n${text}`,
    outro: `You wrote: "${inquiry.message.length > 300 ? `${inquiry.message.slice(0, 300)}…` : inquiry.message}"`,
  });
  // awaited: the admin should know if the email didn't go out
  await sendEmail({ to: inquiry.email, subject: `Re: ${inquiry.topic} — TourPro`, ...content });

  inquiry.reply = { message: text, repliedAt: new Date(), by: new Types.ObjectId(adminId) };
  inquiry.status = "replied";
  await inquiry.save();
  return inquiry.populate("reply.by", "name");
};

const deleteInquiry = async (id: string) => {
  const deleted = await Inquiry.findByIdAndDelete(id);
  if (!deleted) throw new AppError(httpStatus.NOT_FOUND, "Message not found");
  return null;
};

export const InquiryService = { createInquiry, getInquiries, setStatus, replyToInquiry, deleteInquiry };
