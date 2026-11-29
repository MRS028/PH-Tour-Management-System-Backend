import httpStatus from "http-status-codes";
import { Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { OtpService } from "./otp.service";

const sendOtp = catchAsync(async (req: Request, res: Response) => {
  const result = await OtpService.sendVerificationOtp(req.body.email);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Verification code sent to your email",
    data: result,
  });
});

const verifyOtp = catchAsync(async (req: Request, res: Response) => {
  const result = await OtpService.verifyOtp(req.body.email, req.body.otp);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Email verified successfully. You can now log in.",
    data: result,
  });
});

export const OtpController = { sendOtp, verifyOtp };
