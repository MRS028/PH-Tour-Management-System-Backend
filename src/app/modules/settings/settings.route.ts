import { Request, Response, Router } from "express";
import { checkAuth } from "../../middlewares/checkAuth";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { Role } from "../user/user.interface";
import { SettingsService } from "./settings.service";

const router = Router();
const admins = checkAuth(Role.ADMIN, Role.SUPER_ADMIN);
const ok = (res: Response, message: string, data: unknown) => sendResponse(res, { statusCode: 200, success: true, message, data });

// GET /settings/public → company contact details for the website
router.get("/public", catchAsync(async (_req: Request, res: Response) => ok(res, "Company details", await SettingsService.publicView())));

// GET /settings → everything, plus payment gateway status (admin)
router.get("/", admins, catchAsync(async (_req: Request, res: Response) => ok(res, "Settings", await SettingsService.adminView())));

// PATCH /settings/company
router.patch("/company", admins, catchAsync(async (req: Request, res: Response) => ok(res, "Company details saved", await SettingsService.updateCompany(req.body ?? {}))));

// PATCH /settings/billing — invoice details (super admin only: they appear on legal documents)
router.patch(
  "/billing",
  checkAuth(Role.SUPER_ADMIN),
  catchAsync(async (req: Request, res: Response) => ok(res, "Invoice settings saved", await SettingsService.updateBilling(req.body ?? {}))),
);

// PATCH /settings/verification { mode: off | optional | required } — admins only
router.patch(
  "/verification",
  admins,
  catchAsync(async (req: Request, res: Response) => ok(res, "ID verification setting saved", await SettingsService.updateVerification(req.body ?? {}))),
);

export const SettingsRoutes = router;
