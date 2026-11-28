/* eslint-disable @typescript-eslint/no-explicit-any */
import { Payment } from "./../payment/payment.model";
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

const getTransactionId = () => {
  return `TRXN${Date.now()}${Math.floor(Math.random() * 1000)}`;
};

/**
 * createBooking => create Payment => update Booking with Payment ID => Real DB
 * if error-> delete created booking and payment (if created) to maintain data integrity
 */

const createBooking = async (payload: Partial<IBooking>, userId: string) => {
  const transactionId = getTransactionId();

  //   session start
  const session = await Booking.startSession();
  session.startTransaction();

  try {
    const user = await User.findById(userId);
    if (!user?.phone || !user?.address) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "Please update your profile with phone and address before making a booking",
      );
    }

    const tour = await Tour.findById(payload.tour).select("costFrom");

    if (!tour?.costFrom) {
      throw new AppError(httpStatus.NOT_FOUND, "No Tour Cost found");
    }

    const amount = Number(tour.costFrom) * Number(payload.guestCount);

    const booking = await Booking.create(
      [
        {
          user: userId,
          status: BOOKING_STATUS.PENDING,
          ...payload,
        },
      ],
      { session },
    );

    //   throw new Error("Simulated error after booking creation");

    const payment = await Payment.create(
      [
        {
          booking: booking[0]._id,
          amount: amount,
          status: BOOKING_STATUS.PENDING,
          transactionId: transactionId,
        },
      ],
      { session },
    );

    const updatedBooking = await Booking.findByIdAndUpdate(
      booking[0]._id,
      { payment: payment[0]._id },
      { new: true, runValidators: true, session },
    )
      .populate("user", "name email phone address")
      .populate("tour", "title costFrom")
      .populate("payment");

    const userAddress = (updatedBooking?.user as any).address;
    const userEmail = (updatedBooking?.user as any).email;
    const userName = (updatedBooking?.user as any).name;
    const userPhone = (updatedBooking?.user as any).phone;

    const sslPayload = {
      address: userAddress,
      email: userEmail,
      name: userName,
      phone: userPhone,
      amount: amount,
      transactionId: transactionId,
      currency: "BDT",
    };

    const sslPayment = await SSLService.sslPaymentInit(sslPayload);

    await session.commitTransaction();
    session.endSession();

    return {
        booking: updatedBooking,
        payment: sslPayment,
    };
  } catch (error: any) {
    await session.abortTransaction();
    session.endSession();
    throw error;
  }
};

const getUserBookings = async (userId: string) => {
  return await Booking.find({ user: userId })
    .sort("-createdAt")
    .populate("tour", "title slug costFrom startDate endDate")
    .populate("payment", "status amount transactionId");
};

const getBookingById = async (bookingId: string, decodedToken: JwtPayload) => {
  const booking = await Booking.findById(bookingId)
    .populate("user", "name email phone address")
    .populate("tour", "title slug costFrom startDate endDate")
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
      .populate("tour", "title costFrom")
      .populate("payment", "status amount transactionId"),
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
  }

  booking.status = status;
  await booking.save();

  return booking;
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
