import { Request, Response, Router } from "express";
import { checkAuth } from "../../middlewares/checkAuth";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { Role } from "../user/user.interface";
import { StatsService } from "./stats.service";
import { getReport } from "./stats.reports";
import { getAttention } from "./stats.attention";

const router = Router();

// GET /api/v1/stats → numbers for the admin overview dashboard
router.get(
  "/",
  checkAuth(Role.ADMIN, Role.SUPER_ADMIN),
  catchAsync(async (_req: Request, res: Response) => {
    const data = await StatsService.getOverview();
    sendResponse(res, { statusCode: 200, success: true, message: "Stats fetched successfully", data });
  }),
);

// GET /api/v1/stats/reports?months=3|6|12 → business report for the Reports page
router.get(
  "/reports",
  checkAuth(Role.ADMIN, Role.SUPER_ADMIN),
  catchAsync(async (req: Request, res: Response) => {
    const months = [3, 6, 12].includes(Number(req.query.months)) ? Number(req.query.months) : 12;
    const data = await getReport(months);
    sendResponse(res, { statusCode: 200, success: true, message: "Report", data });
  }),
);

// GET /api/v1/stats/attention → what is waiting on the team (overview "Needs attention" panel)
router.get(
  "/attention",
  checkAuth(Role.ADMIN, Role.SUPER_ADMIN),
  catchAsync(async (_req: Request, res: Response) => {
    sendResponse(res, { statusCode: 200, success: true, message: "Needs attention", data: await getAttention() });
  }),
);

export const StatsRoutes = router;
