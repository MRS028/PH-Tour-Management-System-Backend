import { Request, Response, Router } from "express";
import httpStatus from "http-status-codes";
import { JwtPayload } from "jsonwebtoken";
import { Types } from "mongoose";
import AppError from "../../errorHelpers/AppError";
import { checkAuth } from "../../middlewares/checkAuth";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { Booking } from "../booking/booking.model";
import { BOOKING_STATUS } from "../booking/booking.interface";
import { NotificationService } from "../notification/notification.service";
import { Role } from "../user/user.interface";
import { User } from "../user/user.model";
import { Tour } from "./tour.model";

/* ------------------------------- service ------------------------------- */

/** Replaces the guide list of a tour. Every id must be an active GUIDE. Newly added guides are notified. */
const setTourGuides = async (tourId: string, guideIds: unknown) => {
  if (!Array.isArray(guideIds) || guideIds.some((id) => !Types.ObjectId.isValid(String(id)))) {
    throw new AppError(httpStatus.BAD_REQUEST, "guides must be a list of user ids");
  }
  const ids = [...new Set(guideIds.map(String))];
  if (ids.length > 10) throw new AppError(httpStatus.BAD_REQUEST, "A tour can have at most 10 guides");

  const tour = await Tour.findById(tourId);
  if (!tour) throw new AppError(httpStatus.NOT_FOUND, "Tour not found");

  const guides = await User.find({ _id: { $in: ids }, role: Role.GUIDE, isDeleted: { $ne: true } }).select("_id");
  if (guides.length !== ids.length) throw new AppError(httpStatus.BAD_REQUEST, "Only users with the Guide role can be assigned");

  const before = new Set((tour.guides ?? []).map(String));
  tour.guides = ids.map((id) => new Types.ObjectId(id));
  await tour.save();

  const added = ids.filter((id) => !before.has(id));
  if (added.length) {
    NotificationService.safe(
      NotificationService.notifyUsers(added, {
        type: "guide_assigned",
        title: "You've been assigned a tour",
        message: `You're guiding ${tour.title}. Check the traveler list in My tours.`,
        link: "/account/guide-tours",
      }),
      "guide_assigned",
    );
  }

  return tour.populate({ path: "guides", select: "name picture email phone" });
};

/** Tours a guide leads, with the confirmed/completed traveler list for each. */
const getMyGuideTours = async (guideId: string) => {
  const tours = await Tour.find({ guides: guideId })
    .select("title slug thumbnail images location startDate endDate maxGuest departureLocation")
    .sort("startDate")
    .lean();

  const bookings = await Booking.find({
    tour: { $in: tours.map((t) => t._id) },
    status: { $in: [BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.COMPLETED] },
  })
    .select("tour user guestCount status coTravelers")
    .populate("user", "name email phone")
    .lean();

  return tours.map((t) => {
    const roster = bookings.filter((b) => String(b.tour) === String(t._id));
    return {
      ...t,
      travelers: roster.reduce((n, b) => n + b.guestCount, 0),
      roster: roster.map((b) => ({ bookingId: b._id, status: b.status, guestCount: b.guestCount, user: b.user, coTravelers: b.coTravelers ?? [] })),
    };
  });
};

/* -------------------------------- routes ------------------------------- */

export const TourGuideRoutes = Router();

// GET /tour/guide/my-tours → the signed-in guide's tours with traveler lists
TourGuideRoutes.get(
  "/guide/my-tours",
  checkAuth(Role.GUIDE),
  catchAsync(async (req: Request, res: Response) => {
    const data = await getMyGuideTours((req.user as JwtPayload).id);
    sendResponse(res, { statusCode: 200, success: true, message: "Your tours", data });
  }),
);

// PUT /tour/:id/guides { guides: [userId] } → admin
TourGuideRoutes.put(
  "/:id/guides",
  checkAuth(Role.ADMIN, Role.SUPER_ADMIN),
  catchAsync(async (req: Request, res: Response) => {
    const data = await setTourGuides(req.params.id, req.body?.guides);
    sendResponse(res, { statusCode: 200, success: true, message: "Guides updated", data });
  }),
);
