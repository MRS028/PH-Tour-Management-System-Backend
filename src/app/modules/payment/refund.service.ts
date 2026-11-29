import axios from "axios";
import httpStatus from "http-status-codes";
import { envVars } from "../../config/env";
import AppError from "../../errorHelpers/AppError";
import { BOOKING_STATUS } from "../booking/booking.interface";
import { Booking } from "../booking/booking.model";
import { onBookingEvent } from "../booking/booking.events";
import { PAYMENT_STATUS } from "./payment.interface";
import { Payment } from "./payment.model";

/**
 * SSLCommerz refund API lives next to the validation API:
 *   …/validator/api/validationserverAPI.php → …/validator/api/merchantTransIDvalidationAPI.php
 */
const refundApiUrl = () => envVars.SSL.SSL_COMMERZ_VALIDATION_API.replace(/[^/]+\.php$/, "merchantTransIDvalidationAPI.php");

interface SslRefundResponse {
  APIConnect?: string;
  status?: string;
  refund_ref_id?: string;
  errorReason?: string;
  refunded_on?: string;
}

const callRefundApi = async (params: Record<string, string>) => {
  try {
    const { data } = await axios.get<SslRefundResponse>(refundApiUrl(), {
      params: { ...params, store_id: envVars.SSL.SSL_COMMERZ_STORE_ID, store_passwd: envVars.SSL.SSL_COMMERZ_STORE_PASSWORD, format: "json" },
      timeout: 20000,
    });
    return data ?? {};
  } catch {
    throw new AppError(httpStatus.BAD_GATEWAY, "Could not reach SSLCommerz. Please try again.");
  }
};

/** Admin: refunds a paid booking (full by default) through SSLCommerz and cancels the booking. */
export const refundBooking = async (bookingId: string, adminId: string, body: { amount?: unknown; remarks?: unknown }) => {
  const payment = await Payment.findOne({ booking: bookingId });
  if (!payment) throw new AppError(httpStatus.NOT_FOUND, "Payment not found for this booking");
  if (payment.refund?.status === "processing" || payment.refund?.status === "refunded") {
    throw new AppError(httpStatus.CONFLICT, "A refund has already been started for this booking");
  }
  if (payment.status !== PAYMENT_STATUS.PAID) throw new AppError(httpStatus.BAD_REQUEST, "Only paid bookings can be refunded");

  const bankTranId = payment.paymentGatewayData?.bank_tran_id as string | undefined;
  const isTest = !!payment.paymentGatewayData?.test_payment;
  if (!bankTranId && !isTest) {
    throw new AppError(httpStatus.BAD_REQUEST, "This payment has no SSLCommerz bank reference, so it can't be refunded automatically. Refund it from the SSLCommerz merchant panel.");
  }

  const amount = body.amount === undefined || body.amount === "" ? payment.amount : Math.round(Number(body.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0 || amount > payment.amount) {
    throw new AppError(httpStatus.BAD_REQUEST, `Refund amount must be between 1 and ${payment.amount}`);
  }
  const remarks = String(body.remarks ?? "").trim() || "Booking cancelled";
  if (remarks.length > 200) throw new AppError(httpStatus.BAD_REQUEST, "Reason is too long (200 characters max)");

  const refundTransId = `RFND${Date.now()}${Math.floor(Math.random() * 1000)}`;
  // test-checkout payments never reached SSLCommerz, so there is nothing to refund there
  const result = isTest
    ? { APIConnect: "DONE", status: "success", refund_ref_id: `TEST-${refundTransId}`, errorReason: "" }
    : await callRefundApi({
    bank_tran_id: bankTranId as string,
    refund_trans_id: refundTransId,
    refund_amount: amount.toFixed(2),
    refund_remarks: remarks,
    v: "1",
  });

  const status = String(result.status ?? "").toLowerCase();
  if (result.APIConnect !== "DONE" || (status !== "success" && status !== "processing")) {
    throw new AppError(httpStatus.BAD_GATEWAY, `SSLCommerz refused the refund: ${result.errorReason || result.APIConnect || "unknown reason"}`);
  }

  payment.status = PAYMENT_STATUS.REFUNDED;
  payment.refund = {
    refundTransId,
    refundRefId: result.refund_ref_id,
    amount,
    remarks,
    status: "processing",
    requestedAt: new Date(),
    by: adminId,
  };
  await payment.save();

  // a refunded trip frees its seats; a refund after the trip (goodwill) keeps it completed
  await Booking.updateOne(
    { _id: bookingId, status: { $nin: [BOOKING_STATUS.COMPLETED, BOOKING_STATUS.CANCELLED] } },
    { status: BOOKING_STATUS.CANCELLED },
  );
  onBookingEvent(bookingId, "refunded");

  return payment;
};

/** Admin: asks SSLCommerz whether the money has reached the customer yet. */
export const refreshRefundStatus = async (bookingId: string) => {
  const payment = await Payment.findOne({ booking: bookingId });
  if (!payment?.refund?.refundRefId) throw new AppError(httpStatus.NOT_FOUND, "No refund found for this booking");

  // a test-checkout refund is settled at once (no money ever moved)
  const result = payment.refund.refundRefId.startsWith("TEST-")
    ? { APIConnect: "DONE", status: "refunded", refunded_on: new Date().toISOString(), errorReason: "" }
    : await callRefundApi({ refund_ref_id: payment.refund.refundRefId });
  const status = String(result.status ?? "").toLowerCase();
  if (result.APIConnect !== "DONE" || !["refunded", "processing", "cancelled"].includes(status)) {
    throw new AppError(httpStatus.BAD_GATEWAY, `SSLCommerz couldn't report the refund status: ${result.errorReason || "unknown reason"}`);
  }

  payment.refund.status = status as "refunded" | "processing" | "cancelled";
  if (result.refunded_on) payment.refund.refundedOn = new Date(result.refunded_on);
  payment.markModified("refund");
  await payment.save();
  return payment;
};
