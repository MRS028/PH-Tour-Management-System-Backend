import { NotificationService } from "../notification/notification.service";
import { Booking } from "./booking.model";
import type { BookingEmailEvent } from "./booking.emails";

const money = (n: number) => `৳${Math.round(n).toLocaleString("en-IN")}`;

/** In-app + real-time notifications for booking events (traveler and admins). */
export const sendBookingNotifications = async (bookingId: string, event: BookingEmailEvent) => {
  const booking = await Booking.findById(bookingId)
    .populate<{ user: { _id: unknown; name: string } }>("user", "name")
    .populate<{ tour: { title: string } }>("tour", "title")
    .populate<{ payment: { amount: number } }>("payment", "amount");
  if (!booking) return;

  const userId = String(booking.user?._id ?? "");
  const tour = booking.tour?.title ?? "a tour";
  const who = booking.user?.name ?? "A traveler";
  const amount = money(booking.payment?.amount ?? 0);
  const mine = "/account/bookings";
  const admin = "/admin/bookings";
  const { notifyUsers, notifyAdmins } = NotificationService;

  switch (event) {
    case "created":
      await notifyUsers([userId], { type: "booking_created", title: "Booking created", message: `Complete the payment of ${amount} to confirm ${tour}.`, link: mine });
      await notifyAdmins({ type: "booking_created", title: "New booking", message: `${who} booked ${tour} for ${booking.guestCount} traveler(s) · ${amount}`, link: admin }, userId);
      break;
    case "paid":
      await notifyUsers([userId], { type: "booking_paid", title: "Payment received 🎉", message: `Your booking for ${tour} is confirmed. Invoice sent to your email.`, link: mine });
      await notifyAdmins({ type: "booking_paid", title: "Payment received", message: `${who} paid ${amount} for ${tour}`, link: admin }, userId);
      break;
    case "payment_failed":
    case "payment_cancelled":
      await notifyUsers([userId], {
        type: "booking_payment_failed",
        title: event === "payment_failed" ? "Payment failed" : "Payment cancelled",
        message: `No money was taken for ${tour}. You can retry from My bookings.`,
        link: mine,
      });
      break;
    case "cancelled":
      await notifyUsers([userId], { type: "booking_cancelled", title: "Booking cancelled", message: `Your booking for ${tour} was cancelled.`, link: mine });
      await notifyAdmins({ type: "booking_cancelled", title: "Booking cancelled", message: `${who}'s booking for ${tour} was cancelled`, link: admin }, userId);
      break;
    case "confirmed":
      await notifyUsers([userId], { type: "booking_confirmed", title: "Booking confirmed", message: `Our team confirmed your booking for ${tour}.`, link: mine });
      break;
    case "refunded":
      await notifyUsers([userId], { type: "booking_refunded", title: "Refund started", message: `We've started the refund for ${tour}. It usually takes 7–10 working days.`, link: mine });
      break;
    case "completed":
      await notifyUsers([userId], { type: "booking_completed", title: "How was your trip?", message: `Tell other travelers about ${tour} — leave a review.`, link: mine });
      break;
  }
};
