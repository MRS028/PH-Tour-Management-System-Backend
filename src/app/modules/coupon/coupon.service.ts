import httpStatus from "http-status-codes";
import { Types } from "mongoose";
import AppError from "../../errorHelpers/AppError";
import { Booking } from "../booking/booking.model";
import { BOOKING_STATUS } from "../booking/booking.interface";
import { Division } from "../division/division.model";
import { Tour } from "../tour/tour.model";
import { Coupon, COUPON_TYPES, ICoupon } from "./coupon.model";

/** Bookings that count as a use: anything not cancelled or failed. */
const LIVE = [BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.COMPLETED];
const usesOf = (couponId: Types.ObjectId, userId?: string) =>
  Booking.countDocuments({ coupon: couponId, status: { $in: LIVE }, ...(userId && { user: userId }) });

const bad = (message: string, code = "COUPON_INVALID") => new AppError(httpStatus.BAD_REQUEST, message, { code });
const money = (n: number) => `৳${Math.round(n).toLocaleString("en-IN")}`;

export interface PricedBooking {
  subtotal: number;
  discount: number;
  total: number;
  coupon?: { _id: Types.ObjectId; code: string; title: string };
}

/**
 * The single place prices are worked out. Checks every rule of the coupon for this tour,
 * traveler and group size. Used both for the preview and when the booking is created.
 */
export const priceBooking = async (input: { tourId: string; guestCount: number; userId?: string; code?: string }): Promise<PricedBooking> => {
  const tour = await Tour.findById(input.tourId).select("costFrom division");
  if (!tour?.costFrom) throw new AppError(httpStatus.BAD_REQUEST, "This tour can't be booked yet");
  const subtotal = tour.costFrom * input.guestCount;
  const code = input.code?.trim().toUpperCase();
  if (!code) return { subtotal, discount: 0, total: subtotal };

  const c = await Coupon.findOne({ code });
  const now = Date.now();
  if (!c || !c.active) throw bad("This promo code doesn't exist or is no longer running");
  if (c.startsAt && c.startsAt.getTime() > now) throw bad(`This code starts on ${c.startsAt.toDateString()}`);
  if (c.endsAt && c.endsAt.getTime() < now) throw bad("This promo code has expired", "COUPON_EXPIRED");
  if (c.tours.length || c.divisions.length) {
    const ok = c.tours.some((t) => t.equals(tour._id)) || c.divisions.some((d) => d.equals(tour.division));
    if (!ok) throw bad("This code isn't valid for this tour");
  }
  if (c.minSpend && subtotal < c.minSpend) throw bad(`This code needs a booking of at least ${money(c.minSpend)}`);
  if (c.usageLimit && (await usesOf(c._id)) >= c.usageLimit) throw bad("This code has been fully used", "COUPON_USED_UP");
  if (input.userId && (await usesOf(c._id, input.userId)) >= (c.perUserLimit ?? 1)) throw bad("You've already used this code", "COUPON_USED_UP");

  let discount = c.type === "percent" ? (subtotal * c.value) / 100 : c.value;
  if (c.type === "percent" && c.maxDiscount) discount = Math.min(discount, c.maxDiscount);
  discount = Math.min(Math.round(discount), subtotal - 1); // never free, never negative
  return { subtotal, discount, total: subtotal - discount, coupon: { _id: c._id, code: c.code, title: c.title } };
};

/* ---------------------------------- admin ---------------------------------- */

const payload = async (b: Record<string, unknown>, creating: boolean) => {
  const out: Partial<ICoupon> & Record<string, unknown> = {};
  const has = (k: string) => b[k] !== undefined;

  if (has("code") || creating) {
    const code = String(b.code ?? "").trim().toUpperCase();
    if (!/^[A-Z0-9-]{3,20}$/.test(code)) throw bad("Code must be 3–20 letters, numbers or dashes");
    out.code = code;
  }
  if (has("title") || creating) {
    const title = String(b.title ?? "").trim();
    if (title.length < 3 || title.length > 80) throw bad("Title must be 3–80 characters");
    out.title = title;
  }
  if (has("description")) out.description = String(b.description ?? "").trim().slice(0, 300);
  if (has("type") || creating) {
    if (!COUPON_TYPES.includes(b.type as never)) throw bad("Type must be percent or fixed");
    out.type = b.type as ICoupon["type"];
  }
  if (has("value") || creating) {
    const v = Number(b.value);
    if (!Number.isFinite(v) || v < 1) throw bad("Discount must be at least 1");
    out.value = v;
  }
  for (const k of ["maxDiscount", "minSpend", "usageLimit", "perUserLimit"] as const) {
    if (!has(k)) continue;
    if (b[k] === null || b[k] === "") {
      out[k] = undefined;
      continue;
    }
    const v = Number(b[k]);
    if (!Number.isFinite(v) || v < (k === "minSpend" ? 0 : 1)) throw bad(`${k} must be a positive number`);
    out[k] = Math.round(v);
  }
  for (const k of ["startsAt", "endsAt"] as const) {
    if (!has(k)) continue;
    if (b[k] === null || b[k] === "") {
      out[k] = undefined;
      continue;
    }
    const d = new Date(String(b[k]));
    if (Number.isNaN(d.getTime())) throw bad(`${k} is not a valid date`);
    out[k] = d;
  }
  if (has("tours")) {
    const ids = Array.isArray(b.tours) ? [...new Set(b.tours.map(String))] : [];
    if (ids.some((id) => !Types.ObjectId.isValid(id)) || (await Tour.countDocuments({ _id: { $in: ids } })) !== ids.length) throw bad("One of the tours doesn't exist");
    out.tours = ids.map((id) => new Types.ObjectId(id));
  }
  if (has("divisions")) {
    const ids = Array.isArray(b.divisions) ? [...new Set(b.divisions.map(String))] : [];
    if (ids.some((id) => !Types.ObjectId.isValid(id)) || (await Division.countDocuments({ _id: { $in: ids } })) !== ids.length) throw bad("One of the divisions doesn't exist");
    out.divisions = ids.map((id) => new Types.ObjectId(id));
  }
  if (has("isPublic")) out.isPublic = Boolean(b.isPublic);
  if (has("active")) out.active = Boolean(b.active);

  const type = out.type;
  const value = out.value;
  if (type === "percent" && value !== undefined && value > 90) throw bad("A percent discount can be at most 90%");
  if (out.startsAt && out.endsAt && out.startsAt > out.endsAt) throw bad("The end date is before the start date");
  return out;
};

const POPULATE = [
  { path: "tours", select: "title slug" },
  { path: "divisions", select: "name" },
];

const withUsage = async <T extends { _id: Types.ObjectId }>(coupons: T[]) => {
  const counts = await Booking.aggregate<{ _id: Types.ObjectId; uses: number; discount: number }>([
    { $match: { coupon: { $in: coupons.map((c) => c._id) }, status: { $in: LIVE } } },
    { $lookup: { from: "payments", localField: "payment", foreignField: "_id", as: "p" } },
    { $group: { _id: "$coupon", uses: { $sum: 1 }, discount: { $sum: { $ifNull: [{ $first: "$p.discount" }, 0] } } } },
  ]);
  return coupons.map((c) => {
    const row = counts.find((x) => x._id.equals(c._id));
    return { ...(c as object), uses: row?.uses ?? 0, discountGiven: row?.discount ?? 0 } as T & { uses: number; discountGiven: number };
  });
};

const list = async () => withUsage(await Coupon.find().sort("-active -createdAt").populate(POPULATE).lean());

const create = async (b: Record<string, unknown>) => {
  const data = await payload(b, true);
  if (await Coupon.exists({ code: data.code })) throw new AppError(httpStatus.CONFLICT, "A coupon with this code already exists");
  return (await Coupon.create(data)).populate(POPULATE);
};

const update = async (id: string, b: Record<string, unknown>) => {
  const existing = await Coupon.findById(id);
  if (!existing) throw new AppError(httpStatus.NOT_FOUND, "Coupon not found");
  const data = await payload(b, false);
  if (data.code && data.code !== existing.code && (await Coupon.exists({ code: data.code }))) throw new AppError(httpStatus.CONFLICT, "A coupon with this code already exists");
  if ((data.type ?? existing.type) === "percent" && (data.value ?? existing.value) > 90) throw bad("A percent discount can be at most 90%");
  const unset = Object.keys(data).filter((k) => data[k] === undefined);
  const set = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
  const saved = await Coupon.findByIdAndUpdate(id, { $set: set, ...(unset.length && { $unset: Object.fromEntries(unset.map((k) => [k, 1])) }) }, { new: true, runValidators: true }).populate(POPULATE);
  return saved;
};

const remove = async (id: string) => {
  if (await Booking.exists({ coupon: id })) {
    throw new AppError(httpStatus.CONFLICT, "This coupon was used on bookings. Switch it off instead of deleting it, so past invoices stay correct.");
  }
  if (!(await Coupon.findByIdAndDelete(id))) throw new AppError(httpStatus.NOT_FOUND, "Coupon not found");
  return null;
};

/* --------------------------------- public ---------------------------------- */

/** Running public offers for the Offers page (no usage numbers, nothing internal). */
const publicOffers = async () => {
  const now = new Date();
  const coupons = await Coupon.find({
    active: true,
    isPublic: true,
    $and: [{ $or: [{ startsAt: null }, { startsAt: { $exists: false } }, { startsAt: { $lte: now } }] }, { $or: [{ endsAt: null }, { endsAt: { $exists: false } }, { endsAt: { $gte: now } }] }],
  })
    .sort("endsAt")
    .populate([
      { path: "tours", select: "title slug thumbnail images" },
      { path: "divisions", select: "name" },
    ])
    .select("code title description type value maxDiscount minSpend endsAt tours divisions usageLimit")
    .lean();
  // hide codes that are already used up
  const withUses = await withUsage(coupons);
  return withUses
    .filter((c) => !c.usageLimit || c.uses < c.usageLimit)
    .map((c) => ({
      _id: c._id,
      code: c.code,
      title: c.title,
      description: c.description,
      type: c.type,
      value: c.value,
      maxDiscount: c.maxDiscount,
      minSpend: c.minSpend,
      endsAt: c.endsAt,
      tours: c.tours,
      divisions: c.divisions,
      spotsLeft: c.usageLimit ? c.usageLimit - c.uses : null,
    }));
};

export const CouponService = { list, create, update, remove, publicOffers, priceBooking };
