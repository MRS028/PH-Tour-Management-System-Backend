import { verifyToken } from "./../utils/jwt";
import httpStatus from "http-status-codes";
import { NextFunction, Request, Response } from "express";
import AppError from "../errorHelpers/AppError";

import { envVars } from "../config/env";
import { JwtPayload } from "jsonwebtoken";
import { isActive } from "../modules/user/user.interface";
import { User } from "../modules/user/user.model";

export const checkAuth =
  (...authRoles: string[]) =>
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      // Authorization header (API clients) or the httpOnly cookie set at login (browser)
      let accessToken = req.headers.authorization || req.cookies?.accessToken;
      if (!accessToken) {
        throw new AppError(httpStatus.UNAUTHORIZED, "No token provided");
      }
      if (accessToken && accessToken.startsWith("Bearer ")) {
        accessToken = accessToken.slice(7, accessToken.length);
      }
      // console.log("Access Token:", accessToken);
      // console.log("JWT Secret:", envVars.JWT_SECRET);

      const verifiedToken = verifyToken(
        accessToken,
        envVars.JWT_SECRET
      ) as JwtPayload;

      const isUserExist = await User.findOne({ email: verifiedToken.email });

      if (!isUserExist) {
        throw new AppError(httpStatus.UNAUTHORIZED, "User does not exist");
      }
      if (
        isUserExist.isActive === isActive.BLOCKED ||
        isUserExist.isActive === isActive.INACTIVE
      ) {
        throw new AppError(
          httpStatus.BAD_REQUEST,
          `User is ${isUserExist.isActive}`
        );
      }
      if (isUserExist.isDeleted) {
        throw new AppError(httpStatus.BAD_REQUEST, "User is deleted");
      }

      // use the role stored in the database, not the one baked into the token at login,
      // so promotions/demotions take effect immediately (tokens live for days)
      const currentRole = isUserExist.role;
      if (!authRoles.includes(currentRole)) {
        throw new AppError(httpStatus.FORBIDDEN, "You are not permitted to view this route");
      }
      req.user = { ...verifiedToken, id: String(isUserExist._id), role: currentRole };
      next();
    } catch (error) {
      next(error);
    }
  };
