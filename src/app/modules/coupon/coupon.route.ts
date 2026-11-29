import { Request, Response, Router } from "express";
import { JwtPayload } from "jsonwebtoken";
import { envVars } from "../../config/env";
import { checkAuth } from "../../middlewares/checkAuth";
import { couponLimiter } from "../../middlewares/rateLimiter";
import { catchAsync } from "../../utils/catchAsync";
import { verifyToken } from "../../utils/jwt";
import { sendResponse } from "../../utils/sendResponse";
import { Role } from "../user/user.interface";
import { CouponService } from "./coupon.service";

const router = Router();
const admins = checkAuth(Role.ADMIN, Role.SUPER_ADMIN);
const ok = (res: Response, message: string, data: unknown, statusCode = 200) => sendResponse(res, { statusCode, success: true, message, data });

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

// GET /coupon/offers → running public offers (Offers page)
router.get("/offers", catchAsync(async (_req: Request, res: Response) => ok(res, "Current offers", await CouponService.publicOffers())));

// POST /coupon/apply { code, tour, guestCount } → price preview with the discount (booking panel)
router.post(
  "/apply",
  couponLimiter,
  catchAsync(async (req: Request, res: Response) => {
    const { code, tour, guestCount } = req.body ?? {};
    const priced = await CouponService.priceBooking({ tourId: String(tour ?? ""), guestCount: Math.max(1, Number(guestCount) || 1), userId: optionalUserId(req), code: String(code ?? "") });
    ok(res, priced.coupon ? `${priced.coupon.code} applied` : "No code applied", { ...priced, coupon: priced.coupon && { code: priced.coupon.code, title: priced.coupon.title } });
  }),
);

// admin
router.get("/", admins, catchAsync(async (_req: Request, res: Response) => ok(res, "Coupons", await CouponService.list())));
router.post("/", admins, catchAsync(async (req: Request, res: Response) => ok(res, "Coupon created", await CouponService.create(req.body ?? {}), 201)));
router.patch("/:id", admins, catchAsync(async (req: Request, res: Response) => ok(res, "Coupon updated", await CouponService.update(req.params.id, req.body ?? {}))));
router.delete("/:id", admins, catchAsync(async (req: Request, res: Response) => ok(res, "Coupon deleted", await CouponService.remove(req.params.id))));

export const CouponRoutes = router;
