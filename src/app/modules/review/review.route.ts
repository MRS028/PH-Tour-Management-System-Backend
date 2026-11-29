import { Request, Response, Router } from "express";
import { JwtPayload } from "jsonwebtoken";
import { checkAuth } from "../../middlewares/checkAuth";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { Role } from "../user/user.interface";
import { ReviewService } from "./review.service";

const router = Router();
const anyone = checkAuth(...Object.values(Role));
const admins = checkAuth(Role.ADMIN, Role.SUPER_ADMIN);
const me = (req: Request) => req.user as JwtPayload;

const pageOf = (req: Request, max = 50) => ({
  page: Math.max(1, Number(req.query.page) || 1),
  limit: Math.min(max, Math.max(1, Number(req.query.limit) || 10)),
});

// GET /review/tour/:tourId → public, published only, with star breakdown
router.get(
  "/tour/:tourId",
  catchAsync(async (req: Request, res: Response) => {
    const { page, limit } = pageOf(req);
    const result = await ReviewService.getTourReviews(req.params.tourId, page, limit);
    sendResponse(res, { statusCode: 200, success: true, message: "Reviews fetched", data: { items: result.data, summary: result.summary }, meta: result.meta });
  }),
);

// GET /review/latest?limit=3 → public, recent 4–5★ reviews for the home page
router.get(
  "/latest",
  catchAsync(async (req: Request, res: Response) => {
    const data = await ReviewService.getLatestReviews(Number(req.query.limit) || 3);
    sendResponse(res, { statusCode: 200, success: true, message: "Latest reviews", data });
  }),
);

// GET /review/me → my reviews
router.get(
  "/me",
  anyone,
  catchAsync(async (req: Request, res: Response) => {
    const data = await ReviewService.getMyReviews(me(req).id);
    sendResponse(res, { statusCode: 200, success: true, message: "Your reviews", data });
  }),
);

// GET /review → admin list (?status=&rating=&searchTerm=&page=&limit=)
router.get(
  "/",
  admins,
  catchAsync(async (req: Request, res: Response) => {
    const result = await ReviewService.getAllReviews(req.query as Record<string, string>);
    sendResponse(res, { statusCode: 200, success: true, message: "Reviews fetched", data: { items: result.data, stats: result.stats }, meta: result.meta });
  }),
);

// POST /review { booking, rating, comment }
router.post(
  "/",
  anyone,
  catchAsync(async (req: Request, res: Response) => {
    const data = await ReviewService.createReview(me(req).id, req.body ?? {});
    sendResponse(res, { statusCode: 201, success: true, message: "Thanks for your review!", data });
  }),
);

// PATCH /review/:id/moderate { status?, reply? } → admin
router.patch(
  "/:id/moderate",
  admins,
  catchAsync(async (req: Request, res: Response) => {
    const data = await ReviewService.moderateReview(req.params.id, req.body ?? {});
    sendResponse(res, { statusCode: 200, success: true, message: "Review updated", data });
  }),
);

// PATCH /review/:id { rating?, comment? } → owner
router.patch(
  "/:id",
  anyone,
  catchAsync(async (req: Request, res: Response) => {
    const data = await ReviewService.updateMyReview(me(req).id, req.params.id, req.body ?? {});
    sendResponse(res, { statusCode: 200, success: true, message: "Review updated", data });
  }),
);

// DELETE /review/:id → owner or admin
router.delete(
  "/:id",
  anyone,
  catchAsync(async (req: Request, res: Response) => {
    const data = await ReviewService.deleteReview({ id: me(req).id, role: me(req).role }, req.params.id);
    sendResponse(res, { statusCode: 200, success: true, message: "Review deleted", data });
  }),
);

export const ReviewRoutes = router;
