import { Request, Response, Router } from "express";
import { JwtPayload } from "jsonwebtoken";
import { envVars } from "../../config/env";
import { checkAuth } from "../../middlewares/checkAuth";
import { inquiryLimiter } from "../../middlewares/rateLimiter";
import { catchAsync } from "../../utils/catchAsync";
import { verifyToken } from "../../utils/jwt";
import { sendResponse } from "../../utils/sendResponse";
import { Role } from "../user/user.interface";
import { InquiryService } from "./inquiry.service";

const router = Router();
const admins = checkAuth(Role.ADMIN, Role.SUPER_ADMIN);

/** The signed-in user's id if there's a valid token; never throws (the form is public). */
const optionalUserId = (req: Request) => {
  try {
    let token: string | undefined = req.headers.authorization || req.cookies?.accessToken;
    if (!token) return undefined;
    if (token.startsWith("Bearer ")) token = token.slice(7);
    return (verifyToken(token, envVars.JWT_SECRET) as JwtPayload).id as string;
  } catch {
    return undefined;
  }
};

// POST /inquiry { name, email, topic, message } → public contact form
router.post(
  "/",
  inquiryLimiter,
  catchAsync(async (req: Request, res: Response) => {
    const data = await InquiryService.createInquiry(req.body ?? {}, optionalUserId(req));
    sendResponse(res, { statusCode: 201, success: true, message: "Thanks! We'll get back to you within one business day.", data });
  }),
);

// GET /inquiry?status=&searchTerm=&page= → admin inbox
router.get(
  "/",
  admins,
  catchAsync(async (req: Request, res: Response) => {
    const result = await InquiryService.getInquiries(req.query as Record<string, string>);
    sendResponse(res, { statusCode: 200, success: true, message: "Messages fetched", data: { items: result.data, byStatus: result.byStatus }, meta: result.meta });
  }),
);

// PATCH /inquiry/:id { status }
router.patch(
  "/:id",
  admins,
  catchAsync(async (req: Request, res: Response) => {
    const data = await InquiryService.setStatus(req.params.id, String(req.body?.status ?? ""));
    sendResponse(res, { statusCode: 200, success: true, message: "Message updated", data });
  }),
);

// POST /inquiry/:id/reply { reply } → emails the sender
router.post(
  "/:id/reply",
  admins,
  catchAsync(async (req: Request, res: Response) => {
    const data = await InquiryService.replyToInquiry(req.params.id, (req.user as JwtPayload).id, String(req.body?.reply ?? ""));
    sendResponse(res, { statusCode: 200, success: true, message: "Reply sent", data });
  }),
);

// DELETE /inquiry/:id
router.delete(
  "/:id",
  admins,
  catchAsync(async (req: Request, res: Response) => {
    const data = await InquiryService.deleteInquiry(req.params.id);
    sendResponse(res, { statusCode: 200, success: true, message: "Message deleted", data });
  }),
);

export const InquiryRoutes = router;
