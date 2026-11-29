import { Request, Response, Router } from "express";
import { JwtPayload } from "jsonwebtoken";
import { checkAuth } from "../../middlewares/checkAuth";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { Role } from "../user/user.interface";
import { NotificationService } from "./notification.service";

const router = Router();
const anyone = checkAuth(...Object.values(Role));
const me = (req: Request) => (req.user as JwtPayload).id as string;

// GET /notification?page=1&limit=20 → { data, meta, unread }
router.get(
  "/",
  anyone,
  catchAsync(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const result = await NotificationService.getMyNotifications(me(req), page, limit);
    sendResponse(res, { statusCode: 200, success: true, message: "Notifications fetched", data: { items: result.data, unread: result.unread }, meta: result.meta });
  }),
);

// GET /notification/preferences → { muted, types }
router.get(
  "/preferences",
  anyone,
  catchAsync(async (req: Request, res: Response) => {
    const data = await NotificationService.getPreferences(me(req));
    sendResponse(res, { statusCode: 200, success: true, message: "Notification preferences", data });
  }),
);

// PATCH /notification/preferences { muted: [type] }
router.patch(
  "/preferences",
  anyone,
  catchAsync(async (req: Request, res: Response) => {
    const data = await NotificationService.setPreferences(me(req), req.body?.muted);
    sendResponse(res, { statusCode: 200, success: true, message: "Notification preferences saved", data });
  }),
);

// PATCH /notification/read-all
router.patch(
  "/read-all",
  anyone,
  catchAsync(async (req: Request, res: Response) => {
    const data = await NotificationService.markAllRead(me(req));
    sendResponse(res, { statusCode: 200, success: true, message: "All notifications marked as read", data });
  }),
);

// PATCH /notification/:id/read
router.patch(
  "/:id/read",
  anyone,
  catchAsync(async (req: Request, res: Response) => {
    const data = await NotificationService.markRead(me(req), req.params.id);
    sendResponse(res, { statusCode: 200, success: true, message: "Notification marked as read", data });
  }),
);

export const NotificationRoutes = router;
