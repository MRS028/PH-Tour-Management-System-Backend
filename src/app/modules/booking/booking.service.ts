/* eslint-disable @typescript-eslint/no-explicit-any */
import { Payment } from "./../payment/payment.model";
import { PAYMENT_STATUS } from "../payment/payment.interface";
import httpStatus from "http-status-codes";
import AppError from "../../errorHelpers/AppError";
import { User } from "../user/user.model";
import { BOOKING_STATUS, IBooking } from "./booking.interface";
import { Booking } from "./booking.model";
import { Tour } from "../tour/tour.model";
import { SSLService } from "../sslcommerz/sslcommerz.service";
import { JwtPayload } from "jsonwebtoken";
import { Role } from "../user/user.interface";
import { QueryBuilder } from "../../utils/QueryBuilder";
import { onBookingEvent } from "./booking.events";
import { priceBooking } from "../coupon/coupon.service";
import { getSettings } from "../settings/settings.service";

const getTransactionId = () => {
  return `TRXN${Date.now()}${Math.floor(Math.random() * 1000)}`;
};

/**
 * createBooking => create Payment => update Booking with Payment ID => Real DB
 * if error-> delete created booking and payment (if created) to maintain data integrity
 */

const createBooking = async (payload: Partial<IBooking> & { couponCode?: string }, userId: string) => {
  const user = await User.findById(userId);
  if (!user?.phone || !user?.address) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Please add your phone number and address to your profile before booking",
      { code: "PROFILE_INCOMPLETE" },
    );
  }

  // ID check, when the agency has made it compulsory (Settings → ID verification)
  const { verification } = await getSettings();
  if (verification.mode === "required" && user.identity?.status !== "approved") {
    throw new AppError(
      httpStatus.FORBIDDEN,
      user.identity?.status === "pending"
        ? "Your ID is still being checked. You can book as soon as it's approved — usually within a few hours."
        : "Please verify your ID (NID and a selfie) from your account before booking.",
      { code: "IDENTITY_REQUIRED" },
    );
  }

  const tour = await Tour.findById(payload.tour).select("title costFrom maxGuest startDate minAge");
  if (!tour) {
    throw new AppError(httpStatus.NOT_FOUND, "Tour not found");
  }
  if (!tour.costFrom) {
    throw new AppError(httpStatus.BAD_REQUEST, "This tour has no price yet and can't be booked");
  }
  if (tour.startDate && tour.startDate.getTime() < Date.now()) {
    throw new AppError(httpStatus.BAD_REQUEST, "This tour has already departed");
  }

  // seats: pending + confirmed bookings count against the group size
  const guestCount = Number(payload.guestCount);
  if (tour.maxGuest) {
    const [taken] = await Booking.aggregate<{ seats: number }>([
      { $match: { tour: tour._id, status: { $in: [BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED] } } },
      { $group: { _id: null, seats: { $sum: "$guestCount" } } },
    ]);
    const left = tour.maxGuest - (taken?.seats ?? 0);
    if (guestCount > left) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        left > 0 ? `Only ${left} seat(s) left on this tour` : "This tour is fully booked",
        { code: "NOT_ENOUGH_SEATS" },
      );
    }
  }

  // everyone besides the person booking must be named (the guide's list and the hotels need it)
  const coTravelers = (payload.coTravelers ?? []).map((c) => ({ ...c, phone: c.phone || undefined, idNumber: c.idNumber || undefined }));
  if (coTravelers.length !== guestCount - 1) {
    throw new AppError(httpStatus.BAD_REQUEST, `Please add the details of ${guestCount - 1} co-traveler${guestCount - 1 === 1 ? "" : "s"}`, { code: "CO_TRAVELERS_REQUIRED" });
  }
  if (tour.minAge) {
    const young = coTravelers.find((c) => c.age < Number(tour.minAge));
    if (young) throw new AppError(httpStatus.BAD_REQUEST, `This tour is for ages ${tour.minAge}+ (${young.name} is ${young.age})`, { code: "MIN_AGE" });
  }

  // price is always worked out here, never taken from the browser
  const priced = await priceBooking({ tourId: String(tour._id), guestCount, userId, code: payload.couponCode });
  const amount = priced.total;
  const transactionId = getTransactionId();

  const session = await Booking.startSession();
  session.startTransaction();

  try {
    const [booking] = await Booking.create(
      [{ user: userId, tour: tour._id, guestCount, coTravelers, status: BOOKING_STATUS.PENDING, ...(priced.coupon && { coupon: priced.coupon._id }) }],
      { session },
    );

    const [payment] = await Payment.create(
      [
        {
          booking: booking._id,
          amount,
          originalAmount: priced.subtotal,
          discount: priced.discount,
          ...(priced.coupon && { couponCode: priced.coupon.code }),
          status: PAYMENT_STATUS.PENDING,
          transactionId,
        },
      ],
      { session },
    );

    booking.payment = payment._id;
    await booking.save({ session });

    await session.commitTransaction();
    session.endSession();

    // The booking is saved before talking to the gateway: if SSLCommerz is down, the traveler keeps
    // their seats and pays later from My bookings ("Pay now" retries with a fresh transaction id).
    let paymentUrl: string | null = null;
    let paymentError: string | undefined;
    try {
      const sslPayment = await SSLService.sslPaymentInit({
        address: user.address,
        email: user.email,
        name: user.name,
        phone: user.phone,
        amount,
        transactionId,
        currency: "BDT",
      });
      paymentUrl = sslPayment.GatewayPageURL as string;
    } catch (error) {
      paymentError = (error as Error).message;
    }

    const populated = await Booking.findById(booking._id)
      .populate("tour", "title slug costFrom thumbnail startDate")
      .populate("payment", "status amount originalAmount discount couponCode transactionId refund.amount refund.status refund.requestedAt refund.refundedOn");

    onBookingEvent(String(booking._id), "created");
    return { booking: populated, paymentUrl, ...(paymentError && { paymentError }) };
  } catch (error: any) {
    if (session.inTransaction()) await session.abortTransaction();
    session.endSession();
    throw error;
  }
};

const getUserBookings = async (userId: string) => {
  return await Booking.find({ user: userId })
    .sort("-createdAt")
    .populate("tour", "title slug costFrom thumbnail startDate endDate location")
    .populate("payment", "status amount originalAmount discount couponCode transactionId refund.amount refund.status refund.requestedAt refund.refundedOn");
};

const getBookingById = async (bookingId: string, decodedToken: JwtPayload) => {
  const booking = await Booking.findById(bookingId)
    .populate("user", "name email phone address")
    .populate("tour", "title slug costFrom thumbnail startDate endDate location")
    .populate("payment");

  if (!booking) {
    throw new AppError(httpStatus.NOT_FOUND, "Booking not found");
  }

  if (!isAdmin(decodedToken) && !isOwner(booking, decodedToken)) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "You are not allowed to view this booking",
    );
  }

  return booking;
};

const getAllBookings = async (query: Record<string, string>) => {
  const queryBuilder = new QueryBuilder(
    Booking.find()
      .populate("user", "name email phone")
      .populate("tour", "title slug costFrom thumbnail startDate")
      .populate("payment", "status amount originalAmount discount couponCode transactionId refund.amount refund.status refund.requestedAt refund.refundedOn"),
    query,
  );

  const bookings = queryBuilder.filter().sort().fields().paginate();

  const [data, meta] = await Promise.all([
    bookings.build(),
    queryBuilder.getMeta(),
  ]);

  return { data, meta };
};

const updateBookingStatus = async (
  bookingId: string,
  status: BOOKING_STATUS,
  decodedToken: JwtPayload,
) => {
  const booking = await Booking.findById(bookingId);

  if (!booking) {
    throw new AppError(httpStatus.NOT_FOUND, "Booking not found");
  }

  // normal users can only cancel their own bookings
  if (!isAdmin(decodedToken)) {
    if (!isOwner(booking, decodedToken)) {
      throw new AppError(
        httpStatus.FORBIDDEN,
        "You are not allowed to update this booking",
      );
    }
    if (status !== BOOKING_STATUS.CANCELLED) {
      throw new AppError(
        httpStatus.FORBIDDEN,
        "You can only cancel your booking",
      );
    }
    // paid bookings need a refund, which only the agency can arrange
    if (booking.status !== BOOKING_STATUS.PENDING && booking.status !== BOOKING_STATUS.FAILED) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        `This booking is ${booking.status}. Please contact us to cancel it.`,
      );
    }
  }

  const previous = booking.status;
  booking.status = status;
  await booking.save();

  if (previous !== status && (status === BOOKING_STATUS.CANCELLED || status === BOOKING_STATUS.CONFIRMED || status === BOOKING_STATUS.COMPLETED)) {
    onBookingEvent(String(booking._id), status);
  }

  // keep the unpaid payment record in step with a cancelled booking
  if (status === BOOKING_STATUS.CANCELLED) {
    await Payment.updateOne(
      { booking: booking._id, status: { $ne: PAYMENT_STATUS.PAID } },
      { status: PAYMENT_STATUS.CANCELLED },
    );
  }

  return booking.populate([
    { path: "tour", select: "title slug costFrom thumbnail startDate endDate location" },
    { path: "payment", select: "status amount originalAmount discount couponCode transactionId refund.amount refund.status refund.requestedAt refund.refundedOn" },
  ]);
};

const isAdmin = (decodedToken: JwtPayload) =>
  decodedToken.role === Role.ADMIN || decodedToken.role === Role.SUPER_ADMIN;

const isOwner = (booking: IBooking, decodedToken: JwtPayload) => {
  // booking.user can be an ObjectId or a populated user document
  const user = booking.user as any;
  const ownerId = user?._id ? user._id.toString() : user?.toString();
  return ownerId === decodedToken.id;
};

export const BookingService = {
  createBooking,
  getUserBookings,
  getBookingById,
  getAllBookings,
  updateBookingStatus,
};
