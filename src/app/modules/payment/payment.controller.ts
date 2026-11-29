import { Request, Response } from "express";
import { JwtPayload } from "jsonwebtoken";
import { envVars } from "../../config/env";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { PaymentService } from "./payment.service";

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

export const PaymentController = {
  initPayment,
  successPayment,
  failPayment,
  cancelPayment,
};
