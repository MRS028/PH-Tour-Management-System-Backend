import { Booking } from "../booking/booking.model";
import { BOOKING_STATUS } from "../booking/booking.interface";
import { Inquiry } from "../inquiry/inquiry.model";
import { Hotel, Vehicle } from "../operations/operations.model";
import { Payment } from "../payment/payment.model";
import { Review, REVIEW_STATUS } from "../review/review.model";
import { Tour } from "../tour/tour.model";
import { User } from "../user/user.model";

const DAY = 24 * 60 * 60 * 1000;

export interface AttentionItem {
  key: string;
  count: number;
  title: string;
  hint: string;
  link: string;
  /** "urgent" items are shown first and in the warning colour */
  level: "urgent" | "normal";
}

/**
 * The admin's to-do list: everything that is waiting on someone in the team.
 * Only items with a count above zero are returned, urgent ones first.
 */
export const getAttention = async (): Promise<AttentionItem[]> => {
  const now = new Date();
  const in14 = new Date(now.getTime() + 14 * DAY);
  const in30 = new Date(now.getTime() + 30 * DAY);

  // tours leaving soon that already have travelers
  const soonTours = await Tour.find({ startDate: { $gte: now, $lte: in30 } }).select("_id guides startDate").lean();
  const booked = new Set(
    (await Booking.distinct("tour", { tour: { $in: soonTours.map((t) => t._id) }, status: { $in: [BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.PENDING] } })).map(String),
  );
  const soonBooked = soonTours.filter((t) => booked.has(String(t._id)));
  const within14 = soonBooked.filter((t) => t.startDate && t.startDate <= in14).map((t) => t._id);

  const [ids, inquiries, reviews, unpaid, refunds, hotels, withVehicle, withHotel] = await Promise.all([
    User.countDocuments({ "identity.status": "pending" }),
    Inquiry.countDocuments({ status: "new" }),
    Review.countDocuments({ status: REVIEW_STATUS.PUBLISHED, "reply.message": { $exists: false }, createdAt: { $gte: new Date(now.getTime() - 30 * DAY) } }),
    Booking.countDocuments({ status: BOOKING_STATUS.PENDING, createdAt: { $lte: new Date(now.getTime() - DAY) } }),
    Payment.countDocuments({ "refund.status": "processing" }),
    Hotel.countDocuments({ status: "active", contractEndsAt: { $gte: now, $lte: in30 } }),
    Vehicle.distinct("tours", { tours: { $in: within14 } }),
    Hotel.distinct("tours", { tours: { $in: within14 } }),
  ]);
  const noGuide = soonBooked.filter((t) => !t.guides?.length).length;
  const vehicleSet = new Set(withVehicle.map(String));
  const hotelSet = new Set(withHotel.map(String));
  const noVehicle = within14.filter((id) => !vehicleSet.has(String(id))).length;
  const noHotel = within14.filter((id) => !hotelSet.has(String(id))).length;

  const items: AttentionItem[] = [
    { key: "identity", count: ids, title: "IDs to check", hint: "Travelers waiting for NID and selfie review", link: "/admin/verifications", level: "urgent" },
    { key: "noGuide", count: noGuide, title: "Tours without a guide", hint: "Booked departures in the next 30 days", link: "/admin/guides", level: "urgent" },
    { key: "noVehicle", count: noVehicle, title: "No transport assigned", hint: "Booked departures in the next 14 days", link: "/admin/transportation", level: "urgent" },
    { key: "noHotel", count: noHotel, title: "No stay assigned", hint: "Booked departures in the next 14 days", link: "/admin/hotels", level: "normal" },
    { key: "inquiries", count: inquiries, title: "New messages", hint: "Contact form and assistant messages not opened yet", link: "/admin/inbox", level: "normal" },
    { key: "reviews", count: reviews, title: "Reviews to answer", hint: "Published in the last 30 days without a reply", link: "/admin/reviews", level: "normal" },
    { key: "unpaid", count: unpaid, title: "Unpaid bookings", hint: "Waiting for payment for more than a day (seats are held)", link: "/admin/bookings", level: "normal" },
    { key: "refunds", count: refunds, title: "Refunds in progress", hint: "Sent to SSLCommerz, not settled yet", link: "/admin/payments", level: "normal" },
    { key: "contracts", count: hotels, title: "Hotel contracts ending", hint: "Active stays whose contract ends within 30 days", link: "/admin/hotels", level: "normal" },
  ];
  return items.filter((i) => i.count > 0).sort((a, b) => (a.level === b.level ? 0 : a.level === "urgent" ? -1 : 1));
};
