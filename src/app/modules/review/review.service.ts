import httpStatus from "http-status-codes";
import { Types } from "mongoose";
import AppError from "../../errorHelpers/AppError";
import { Booking } from "../booking/booking.model";
import { BOOKING_STATUS } from "../booking/booking.interface";
import { NotificationService } from "../notification/notification.service";
import { Tour } from "../tour/tour.model";
import { Role } from "../user/user.interface";
import { User } from "../user/user.model";
import { Review, REVIEW_STATUS } from "./review.model";

const POPULATE_PUBLIC = [{ path: "user", select: "name picture" }];
const POPULATE_ADMIN = [
  { path: "user", select: "name email picture" },
  { path: "tour", select: "title slug thumbnail" },
];

const isAdmin = (role?: string) => role === Role.ADMIN || role === Role.SUPER_ADMIN;

const assertRating = (rating: unknown) => {
  const n = Number(rating);
  if (!Number.isInteger(n) || n < 1 || n > 5) throw new AppError(httpStatus.BAD_REQUEST, "Rating must be a whole number from 1 to 5");
  return n;
};

const assertComment = (comment: unknown) => {
  const text = String(comment ?? "").trim();
  if (text.length < 10) throw new AppError(httpStatus.BAD_REQUEST, "Please write at least 10 characters");
  if (text.length > 1500) throw new AppError(httpStatus.BAD_REQUEST, "Review is too long (1500 characters max)");
  return text;
};

/** Recomputes the tour's average from published reviews. */
const syncTourRating = async (tourId: Types.ObjectId | string) => {
  const [agg] = await Review.aggregate<{ avg: number; count: number }>([
    { $match: { tour: new Types.ObjectId(String(tourId)), status: REVIEW_STATUS.PUBLISHED } },
    { $group: { _id: null, avg: { $avg: "$rating" }, count: { $sum: 1 } } },
  ]);
  await Tour.updateOne(
    { _id: tourId },
    { ratingAvg: agg ? Math.round(agg.avg * 10) / 10 : 0, ratingCount: agg?.count ?? 0 },
  );
};

/** A traveler can review a booking once the trip is over. */
const isReviewable = (status: string, endDate?: Date | null) =>
  status === BOOKING_STATUS.COMPLETED ||
  (status === BOOKING_STATUS.CONFIRMED && !!endDate && new Date(endDate).getTime() < Date.now());

const createReview = async (userId: string, payload: { booking?: string; rating?: unknown; comment?: unknown }) => {
  if (!payload.booking || !Types.ObjectId.isValid(payload.booking)) throw new AppError(httpStatus.BAD_REQUEST, "Booking is required");
  const rating = assertRating(payload.rating);
  const comment = assertComment(payload.comment);

  const booking = await Booking.findById(payload.booking).populate<{ tour: { _id: Types.ObjectId; title: string; endDate?: Date } }>("tour", "title endDate");
  if (!booking || String(booking.user) !== userId) throw new AppError(httpStatus.NOT_FOUND, "Booking not found");
  if (!booking.tour) throw new AppError(httpStatus.BAD_REQUEST, "This tour no longer exists");
  if (!isReviewable(booking.status, booking.tour.endDate)) {
    throw new AppError(httpStatus.BAD_REQUEST, "You can review this tour once the trip is completed", { code: "NOT_REVIEWABLE" });
  }
  if (await Review.exists({ booking: booking._id })) {
    throw new AppError(httpStatus.CONFLICT, "You've already reviewed this booking", { code: "ALREADY_REVIEWED" });
  }

  const review = await Review.create({ user: userId, tour: booking.tour._id, booking: booking._id, rating, comment });
  await syncTourRating(booking.tour._id);

  const who = (await User.findById(userId).select("name"))?.name ?? "A traveler";
  NotificationService.safe(
    NotificationService.notifyAdmins({
      type: "review_created",
      title: `New ${rating}★ review`,
      message: `${who} reviewed ${booking.tour.title}: "${comment.slice(0, 80)}${comment.length > 80 ? "…" : ""}"`,
      link: "/admin/reviews",
    }),
    "review_created",
  );

  return review.populate(POPULATE_PUBLIC);
};

const updateMyReview = async (userId: string, id: string, payload: { rating?: unknown; comment?: unknown }) => {
  const review = await Review.findOne({ _id: id, user: userId });
  if (!review) throw new AppError(httpStatus.NOT_FOUND, "Review not found");
  if (payload.rating !== undefined) review.rating = assertRating(payload.rating);
  if (payload.comment !== undefined) review.comment = assertComment(payload.comment);
  await review.save();
  await syncTourRating(review.tour);
  return review.populate(POPULATE_PUBLIC);
};

const deleteReview = async (requester: { id: string; role: string }, id: string) => {
  const review = await Review.findById(id);
  if (!review || (!isAdmin(requester.role) && String(review.user) !== requester.id)) {
    throw new AppError(httpStatus.NOT_FOUND, "Review not found");
  }
  await review.deleteOne();
  await syncTourRating(review.tour);
  return null;
};

/** Public list for a tour, plus the star breakdown. */
const getTourReviews = async (tourId: string, page = 1, limit = 10) => {
  if (!Types.ObjectId.isValid(tourId)) throw new AppError(httpStatus.BAD_REQUEST, "Invalid tour id");
  const filter = { tour: tourId, status: REVIEW_STATUS.PUBLISHED };
  const [data, total, breakdown] = await Promise.all([
    Review.find(filter).sort("-createdAt").skip((page - 1) * limit).limit(limit).populate(POPULATE_PUBLIC).select("-booking"),
    Review.countDocuments(filter),
    Review.aggregate<{ _id: number; count: number }>([
      { $match: { tour: new Types.ObjectId(tourId), status: REVIEW_STATUS.PUBLISHED } },
      { $group: { _id: "$rating", count: { $sum: 1 } } },
    ]),
  ]);
  const stars: Record<string, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;
  breakdown.forEach((b) => {
    stars[b._id] = b.count;
    sum += b._id * b.count;
  });
  const summary = { average: total ? Math.round((sum / total) * 10) / 10 : 0, count: total, stars };
  return { data, summary, meta: { page, limit, total, totalPage: Math.ceil(total / limit) } };
};

/** Public: recent well-rated reviews with real text, for the home page. */
const getLatestReviews = async (limit = 3) =>
  Review.find({ status: REVIEW_STATUS.PUBLISHED, rating: { $gte: 4 }, $expr: { $gte: [{ $strLenCP: "$comment" }, 30] } })
    .sort("-createdAt")
    .limit(Math.min(6, Math.max(1, limit)))
    .populate([{ path: "user", select: "name picture" }, { path: "tour", select: "title slug" }])
    .select("rating comment createdAt user tour");

/** The signed-in traveler's reviews (used to mark bookings as reviewed). */
const getMyReviews = async (userId: string) =>
  Review.find({ user: userId }).sort("-createdAt").populate({ path: "tour", select: "title slug thumbnail" });

/** Admin list with optional ?status=&rating=&searchTerm= filters. */
const getAllReviews = async (query: Record<string, string>) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const filter: Record<string, unknown> = {};
  if (query.status && Object.values(REVIEW_STATUS).includes(query.status as REVIEW_STATUS)) filter.status = query.status;
  if (query.rating) filter.rating = Number(query.rating);
  if (query.tour && Types.ObjectId.isValid(query.tour)) filter.tour = query.tour;
  if (query.searchTerm) filter.comment = { $regex: query.searchTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };

  const [data, total, stats] = await Promise.all([
    Review.find(filter).sort("-createdAt").skip((page - 1) * limit).limit(limit).populate(POPULATE_ADMIN),
    Review.countDocuments(filter),
    Review.aggregate<{ _id: null; avg: number; count: number; hidden: number; unreplied: number }>([
      {
        $group: {
          _id: null,
          avg: { $avg: "$rating" },
          count: { $sum: 1 },
          hidden: { $sum: { $cond: [{ $eq: ["$status", REVIEW_STATUS.HIDDEN] }, 1, 0] } },
          unreplied: { $sum: { $cond: [{ $ifNull: ["$reply.message", false] }, 0, 1] } },
        },
      },
    ]),
  ]);
  const s = stats[0];
  return {
    data,
    stats: { average: s ? Math.round(s.avg * 10) / 10 : 0, total: s?.count ?? 0, hidden: s?.hidden ?? 0, unreplied: s?.unreplied ?? 0 },
    meta: { page, limit, total, totalPage: Math.ceil(total / limit) },
  };
};

/** Admin: hide/publish and/or reply. An empty reply removes it. */
const moderateReview = async (id: string, payload: { status?: string; reply?: string }) => {
  const review = await Review.findById(id);
  if (!review) throw new AppError(httpStatus.NOT_FOUND, "Review not found");

  if (payload.status !== undefined) {
    if (!Object.values(REVIEW_STATUS).includes(payload.status as REVIEW_STATUS)) throw new AppError(httpStatus.BAD_REQUEST, "Invalid status");
    review.status = payload.status as REVIEW_STATUS;
  }
  if (payload.reply !== undefined) {
    const message = String(payload.reply).trim();
    if (message.length > 1000) throw new AppError(httpStatus.BAD_REQUEST, "Reply is too long (1000 characters max)");
    review.reply = message ? { message, repliedAt: new Date() } : undefined;
  }
  await review.save();
  await syncTourRating(review.tour);

  if (payload.reply && String(payload.reply).trim()) {
    const tour = await Tour.findById(review.tour).select("title slug");
    NotificationService.safe(
      NotificationService.notifyUsers([String(review.user)], {
        type: "review_created",
        title: "TourPro replied to your review",
        message: `We replied to your review of ${tour?.title ?? "your tour"}.`,
        link: tour ? `/tours/${tour.slug}#reviews` : undefined,
      }),
      "review_reply",
    );
  }
  return review.populate(POPULATE_ADMIN);
};

export const ReviewService = {
  isReviewable,
  syncTourRating,
  createReview,
  updateMyReview,
  deleteReview,
  getTourReviews,
  getMyReviews,
  getLatestReviews,
  getAllReviews,
  moderateReview,
};
