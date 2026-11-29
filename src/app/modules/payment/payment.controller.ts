import { Request, Response } from "express";
import { JwtPayload } from "jsonwebtoken";
import { envVars } from "../../config/env";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { PaymentService } from "./payment.service";
import { getInvoiceData, renderInvoicePdf } from "./invoice.service";
import { refreshRefundStatus, refundBooking } from "./refund.service";

const initPayment = catchAsync(async (req: Request, res: Response) => {
  const result = await PaymentService.initPayment(req.params.bookingId, req.user as JwtPayload);
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Payment session created",
    data: result,
  });
});

/** SSLCommerz posts the form back here; we read our own query params + its body (val_id). */
const params = (req: Request) => {
  const transactionId = String(req.query.transactionId ?? req.body?.tran_id ?? "");
  const amount = String(req.query.amount ?? req.body?.amount ?? "");
  return { transactionId, amount };
};

const redirectTo = (res: Response, base: string, fields: Record<string, string>) => {
  res.redirect(`${base}?${new URLSearchParams(fields).toString()}`);
};

const successPayment = catchAsync(async (req: Request, res: Response) => {
  const { transactionId, amount } = params(req);
  const result = await PaymentService.successPayment(transactionId, req.body?.val_id);

  if (result.success) {
    redirectTo(res, envVars.SSL.SSL_COMMERZ_SUCCESS_FRONTEND_URL, {
      transactionId,
      amount,
      status: "success",
      message: result.message,
      bookingId: result.bookingId ?? "",
    });
  } else {
    redirectTo(res, envVars.SSL.SSL_COMMERZ_FAIL_FRONTEND_URL, { transactionId, amount, status: "fail", message: result.message });
  }
});

/** SSLCommerz IPN (server to server). Always 200 so SSLCommerz doesn't keep retrying. */
const ipnPayment = catchAsync(async (req: Request, res: Response) => {
  const result = await PaymentService.ipnPayment(req.body ?? {});
  // eslint-disable-next-line no-console
  console.log(`SSLCommerz IPN ${String(req.body?.tran_id ?? "?")}: ${result.reason}`);
  res.status(200).json({ success: true, ...result });
});

const failPayment = catchAsync(async (req: Request, res: Response) => {
  const { transactionId, amount } = params(req);
  const result = await PaymentService.failPayment(transactionId);
  redirectTo(res, envVars.SSL.SSL_COMMERZ_FAIL_FRONTEND_URL, { transactionId, amount, status: "fail", message: result.message });
});

const cancelPayment = catchAsync(async (req: Request, res: Response) => {
  const { transactionId, amount } = params(req);
  const result = await PaymentService.cancelPayment(transactionId);
  redirectTo(res, envVars.SSL.SSL_COMMERZ_CANCEL_FRONTEND_URL, { transactionId, amount, status: "cancel", message: result.message });
});

/** GET /payment/invoice/:bookingId → PDF (owner or admin, paid bookings only) */
const downloadInvoice = catchAsync(async (req: Request, res: Response) => {
  const user = req.user as JwtPayload;
  const data = await getInvoiceData(req.params.bookingId, { id: user.id, role: user.role });
  const pdf = await renderInvoicePdf(data);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `${req.query.inline ? "inline" : "attachment"}; filename="${data.invoiceNo}.pdf"`);
  res.setHeader("Content-Length", pdf.length);
  res.end(pdf);
});

/** Admin: POST /payment/refund/:bookingId { amount?, remarks? } */
const refund = catchAsync(async (req: Request, res: Response) => {
  const data = await refundBooking(req.params.bookingId, (req.user as JwtPayload).id, req.body ?? {});
  sendResponse(res, { statusCode: 200, success: true, message: "Refund started. The traveler has been emailed.", data });
});

/** Admin: GET /payment/refund/:bookingId/status — asks SSLCommerz for the latest refund status */
const refundStatus = catchAsync(async (req: Request, res: Response) => {
  const data = await refreshRefundStatus(req.params.bookingId);
  sendResponse(res, { statusCode: 200, success: true, message: `Refund is ${data.refund?.status}`, data });
});

export const PaymentController = {
  refund,
  refundStatus,
  ipnPayment,
  downloadInvoice,
  initPayment,
  successPayment,
  failPayment,
  cancelPayment,
};
