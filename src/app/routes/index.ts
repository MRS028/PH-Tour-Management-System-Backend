import { Router } from "express";
import { UserRoutes } from "../modules/user/user.route";
import { AuthRoutes } from "../modules/auth/auth.router";
import { DivisionRoute } from "../modules/division/division.route";
import { TourRoutes } from "../modules/tour/tour.route";
import { BookingRoutes } from "../modules/booking/booking.route";
import { PaymentRoutes } from "../modules/payment/payment.route";
import { OtpRoutes } from "../modules/otp/otp.route";
import { StatsRoutes } from "../modules/stats/stats.route";
import { NotificationRoutes } from "../modules/notification/notification.route";
import { ReviewRoutes } from "../modules/review/review.route";
import { InquiryRoutes } from "../modules/inquiry/inquiry.route";
import { AssistantRoutes } from "../modules/assistant/assistant.route";
import { HotelRoutes, VehicleRoutes } from "../modules/operations/operations.route";
import { CouponRoutes } from "../modules/coupon/coupon.route";
import { SettingsRoutes } from "../modules/settings/settings.route";
import { AuditRoutes } from "../modules/audit/audit";
import { IdentityRoutes } from "../modules/identity/identity";

export const router = Router();

const moduleRoutes = [
  {
    path: "/user",
    route: UserRoutes,
  },
  {
    path: "/auth",
    route: AuthRoutes,
  },
  {
    path: "/division",
    route: DivisionRoute,
  },
  {
    path: "/tour",
    route: TourRoutes,
  },
  {
    path: "/booking",
    route: BookingRoutes,
  },
  {
    path: "/payment",
    route: PaymentRoutes,
  },
  {
    path: "/otp",
    route: OtpRoutes,
  },
  {
    path: "/stats",
    route: StatsRoutes,
  },
  {
    path: "/notification",
    route: NotificationRoutes,
  },
  {
    path: "/review",
    route: ReviewRoutes,
  },
  {
    path: "/inquiry",
    route: InquiryRoutes,
  },
  {
    path: "/assistant",
    route: AssistantRoutes,
  },
  {
    path: "/vehicle",
    route: VehicleRoutes,
  },
  {
    path: "/hotel",
    route: HotelRoutes,
  },
  {
    path: "/coupon",
    route: CouponRoutes,
  },
  {
    path: "/settings",
    route: SettingsRoutes,
  },
  {
    path: "/audit",
    route: AuditRoutes,
  },
  {
    path: "/identity",
    route: IdentityRoutes,
  },

];

moduleRoutes.forEach((route) => {
  router.use(route.path, route.route);
});
