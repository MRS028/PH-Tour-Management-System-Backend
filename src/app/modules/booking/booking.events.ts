import { queueBookingEmail, type BookingEmailEvent } from "./booking.emails";
import { sendBookingNotifications } from "./booking.notifications";
import { NotificationService } from "../notification/notification.service";

export type BookingEvent = BookingEmailEvent;

/**
 * Single place where booking lifecycle events fan out (emails, notifications, …).
 * Never throws — side effects must not break the booking/payment flow.
 */
export const onBookingEvent = (bookingId: string, event: BookingEvent) => {
  queueBookingEmail(bookingId, event);
  NotificationService.safe(sendBookingNotifications(bookingId, event), event);
};
