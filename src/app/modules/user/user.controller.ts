/* eslint-disable @typescript-eslint/no-unused-vars */
import { NextFunction, Request, Response } from "express";
import httpStatus from "http-status-codes";
import { UserServices } from "./user.service";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { verifyToken } from "../../utils/jwt";
import { envVars } from "../../config/env";
import { JwtPayload } from "jsonwebtoken";
import { OtpService } from "../otp/otp.service";
import { NotificationService } from "../notification/notification.service";

// const createUser = async (req: Request, res: Response, next: NextFunction) => {
//   try {
//     const user = await UserServices.createUser(req.body);

//     res.status(httpStatus.CREATED).json({
//       success: true,
//       message: "User created successfully",
//       user,
//     });
//   } catch (error: any) {
//     // console.log(error);
//     next(error);
//   }
// };

//get-all-users previous code
// const getAllUsers = async (req: Request, res: Response, next: NextFunction) => {
//   try {
//     const users = await UserServices.getAllUsers();
//     res.status(httpStatus.OK).json({
//       success: true,
//       message: "Users fetched successfully",
//       users,
//     });
//   } catch (error: any) {
//     // console.log(error);
//     next(error);
//   }
// };

const createUser = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const user = await UserServices.createUser(req.body);

    // the account exists even if the email fails — the user can resend from the verify page
    let emailSent = true;
    try {
      await OtpService.sendVerificationOtp(user.email);
    } catch {
      emailSent = false;
    }

    NotificationService.safe(
      NotificationService.notifyAdmins({ type: "user_registered", title: "New traveler signed up", message: `${user.name} (${user.email}) created an account`, link: `/admin/customers/${user._id}` }),
      "user_registered",
    );

    const { password, ...safeUser } = user.toObject();
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.CREATED,
      message: emailSent
        ? "Account created. We sent a verification code to your email."
        : "Account created, but we couldn't send the verification email. Please request a new code.",
      data: { user: safeUser, emailSent },
    });
  }
);
const updateUser = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const userId = req.params.id;
    const verifiedToken = req.user as JwtPayload;
    
    if (!verifiedToken) {
      throw new Error("Unauthorized");
    }

    // optional avatar upload (multipart field "file")
    const payload = { ...req.body, ...(req.file && { picture: req.file.path }) };
    const user = await UserServices.updateUser(userId, payload, verifiedToken);
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "User updated successfully",
      data: user,
    });
  }
);

const getMe = catchAsync(async (req: Request, res: Response) => {
  const user = await UserServices.getMe((req.user as JwtPayload).id);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Current user fetched successfully",
    data: user,
  });
});

const getAllUsers = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const result = await UserServices.getAllUsers(req.query as Record<string, string>);
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "All users fetched successfully",
      meta: result.meta,
      data: result.data,
    });
  }
);

export const UserControllers = {
  createUser,
  getMe,
  getAllUsers,
  updateUser
};
