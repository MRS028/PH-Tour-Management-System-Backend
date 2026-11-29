import { Request, Response, Router } from "express";
import { checkAuth } from "../../middlewares/checkAuth";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { Role } from "../user/user.interface";
import { OperationsService as S } from "./operations.service";

const admins = checkAuth(Role.ADMIN, Role.SUPER_ADMIN);
const ok = (res: Response, message: string, data: unknown, statusCode = 200) => sendResponse(res, { statusCode, success: true, message, data });

/* /vehicle — fleet (admin only) */
export const VehicleRoutes = Router();
VehicleRoutes.use(admins);
VehicleRoutes.get("/", catchAsync(async (req: Request, res: Response) => ok(res, "Vehicles", await S.listVehicles(req.query as Record<string, string>))));
VehicleRoutes.get(
  "/departures",
  catchAsync(async (req: Request, res: Response) => ok(res, "Upcoming departures", await S.upcomingDepartures(Math.min(90, Number(req.query.days) || 30)))),
);
VehicleRoutes.post("/", catchAsync(async (req: Request, res: Response) => ok(res, "Vehicle added", await S.createVehicle(req.body ?? {}), 201)));
VehicleRoutes.patch("/:id", catchAsync(async (req: Request, res: Response) => ok(res, "Vehicle updated", await S.updateVehicle(req.params.id, req.body ?? {}))));
VehicleRoutes.delete("/:id", catchAsync(async (req: Request, res: Response) => ok(res, "Vehicle deleted", await S.deleteVehicle(req.params.id))));

/* /hotel — partner hotels (admin only) */
export const HotelRoutes = Router();
HotelRoutes.use(admins);
HotelRoutes.get("/", catchAsync(async (req: Request, res: Response) => ok(res, "Hotels", await S.listHotels(req.query as Record<string, string>))));
HotelRoutes.post("/", catchAsync(async (req: Request, res: Response) => ok(res, "Hotel added", await S.createHotel(req.body ?? {}), 201)));
HotelRoutes.patch("/:id", catchAsync(async (req: Request, res: Response) => ok(res, "Hotel updated", await S.updateHotel(req.params.id, req.body ?? {}))));
HotelRoutes.delete("/:id", catchAsync(async (req: Request, res: Response) => ok(res, "Hotel deleted", await S.deleteHotel(req.params.id))));
