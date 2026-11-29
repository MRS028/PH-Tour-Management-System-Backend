import httpStatus from "http-status-codes";
import { JwtPayload } from "jsonwebtoken";
import AppError from "../../errorHelpers/AppError";
import { BOOKING_STATUS } from "../booking/booking.interface";
import { Booking } from "../booking/booking.model";
import { SSLService } from "../sslcommerz/sslcommerz.service";
import { Role } from "../user/user.interface";
import { IUser } from "../user/user.interface";
import { PAYMENT_STATUS } from "./payment.interface";
import { Payment } from "./payment.model";
import { onBookingEvent } from "../booking/booking.events";

const newTransactionId = () => `TRXN${Date.now()}${Math.floor(Math.random() * 1000)}`;

/** Starts (or retries) payment for a pending/failed booking and returns the SSLCommerz page URL. */
const initPayment = async (bookingId: string, decodedToken: JwtPayload) => {
  const booking = await Booking.findById(bookingId).populate<{ user: IUser & { _id: string } }>("user", "name email phone address");
  if (!booking) {
    throw new AppError(httpStatus.NOT_FOUND, "Booking not found");
  }

  const isAdmin = decodedToken.role === Role.ADMIN || decodedToken.role === Role.SUPER_ADMIN;
  if (!isAdmin && String(booking.user._id) !== decodedToken.id) {
    throw new AppError(httpStatus.FORBIDDEN, "You can only pay for your own bookings");
  }
  if (booking.status === BOOKING_STATUS.CANCELLED || booking.status === BOOKING_STATUS.COMPLETED) {
    throw new AppError(httpStatus.BAD_REQUEST, `This booking is ${booking.status} and can't be paid`);
  }

  const payment = await Payment.findOne({ booking: bookingId });
  if (!payment) {
    throw new AppError(httpStatus.NOT_FOUND, "Payment record not found for this booking");
  }
  if (payment.status === PAYMENT_STATUS.PAID) {
    throw new AppError(httpStatus.BAD_REQUEST, "This booking is already paid");
  }

  // SSLCommerz rejects re-used transaction ids, so every attempt gets a fresh one
  payment.transactionId = newTransactionId();
  payment.status = PAYMENT_STATUS.PENDING;
  await payment.save();
  if (booking.status === BOOKING_STATUS.FAILED) {
    booking.status = BOOKING_STATUS.PENDING;
    await booking.save();
  }

  const sslPayment = await SSLService.sslPaymentInit({
    address: booking.user.address as string,
    email: booking.user.email,
    phone: booking.user.phone as string,
    name: booking.user.name,
    currency: "BDT",
    amount: payment.amount,
    transactionId: payment.transactionId,
  });

  return { paymentUrl: sslPayment.GatewayPageURL as string };
};

/** Updates payment + booking together so they never disagree. */
const settle = async (transactionId: string, paymentStatus: PAYMENT_STATUS, bookingStatus: BOOKING_STATUS, gatewayData?: unknown) => {
  const session = await Booking.startSession();
  session.startTransaction();
  try {
    const payment = await Payment.findOneAndUpdate(
      { transactionId, status: { $ne: PAYMENT_STATUS.PAID } }, // never overwrite a paid payment
      { status: paymentStatus, ...(gatewayData ? { paymentGatewayData: gatewayData } : {}) },
      { new: true, runValidators: true, session },
    );
    if (payment) {
      await Booking.findByIdAndUpdate(payment.booking, { status: bookingStatus }, { runValidators: true, session });
    }
    await session.commitTransaction();
    return payment;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

const successPayment = async (transactionId: string, valId?: string) => {
  const payment = await Payment.findOne({ transactionId });
  if (!payment) {
    return { success: false, message: "Payment not found" };
  }
  if (payment.status === PAYMENT_STATUS.PAID) {
    return { success: true, message: "Payment already completed", bookingId: String(payment.booking) };
  }

  const { valid, data } = valId ? await SSLService.validatePayment(valId, transactionId, payment.amount) : { valid: false, data: null };
  if (!valid) {
    await settle(transactionId, PAYMENT_STATUS.FAILED, BOOKING_STATUS.FAILED, data ?? undefined);
    return { success: false, message: "We could not verify this payment with SSLCommerz" };
  }

  const paid = await settle(transactionId, PAYMENT_STATUS.PAID, BOOKING_STATUS.CONFIRMED, data);
  if (paid) onBookingEvent(String(paid.booking), "paid");
  return { success: true, message: "Payment completed successfully", bookingId: String(payment.booking) };
};

/**
 * IPN: SSLCommerz calls this server-to-server after a payment, even when the traveler closed the
 * browser before the redirect. Only a payment confirmed by the validation API changes anything,
 * so a forged notification can't mark a booking paid or failed. Safe to receive more than once.
 */
const ipnPayment = async (body: Record<string, unknown>) => {
  const transactionId = String(body.tran_id ?? "");
  const valId = String(body.val_id ?? "");
  const status = String(body.status ?? "").toUpperCase();
  if (!transactionId) return { handled: false, reason: "missing tran_id" };

  const payment = await Payment.findOne({ transactionId });
  if (!payment) return { handled: false, reason: "unknown transaction" };
  if (payment.status === PAYMENT_STATUS.PAID) return { handled: true, reason: "already paid" };
  if ((status !== "VALID" && status !== "VALIDATED") || !valId) return { handled: false, reason: `ignored status ${status || "none"}` };

  const { valid, data } = await SSLService.validatePayment(valId, transactionId, payment.amount);
  if (!valid) return { handled: false, reason: "validation failed" };

  const paid = await settle(transactionId, PAYMENT_STATUS.PAID, BOOKING_STATUS.CONFIRMED, data);
  if (paid) onBookingEvent(String(paid.booking), "paid");
  return { handled: true, reason: "confirmed" };
};

const failPayment = async (transactionId: string) => {
  const payment = await settle(transactionId, PAYMENT_STATUS.FAILED, BOOKING_STATUS.FAILED);
  if (payment) onBookingEvent(String(payment.booking), "payment_failed");
  return { success: false, message: "Payment failed" };
};

const cancelPayment = async (transactionId: string) => {
  const payment = await settle(transactionId, PAYMENT_STATUS.CANCELLED, BOOKING_STATUS.FAILED);
  if (payment) onBookingEvent(String(payment.booking), "payment_cancelled");
  return { success: false, message: "Payment cancelled" };
};

export const PaymentService = {
  initPayment,
  successPayment,
  ipnPayment,
  failPayment,
  cancelPayment,
};
