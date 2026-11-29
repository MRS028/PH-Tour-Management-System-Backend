/* eslint-disable no-console */
import { Booking } from "../modules/booking/booking.model";
import { BOOKING_STATUS } from "../modules/booking/booking.interface";
import { BookingService } from "../modules/booking/booking.service";
import { Tour } from "../modules/tour/tour.model";
import { Role } from "../modules/user/user.interface";

const EVERY_MS = 60 * 60 * 1000; // hourly
const SYSTEM = { id: "system", role: Role.SUPER_ADMIN };

/**
 * Moves bookings along on their own:
 *  - confirmed → completed once the tour's end date has passed (sends the "how was your trip?" email)
 *  - pending/failed → cancelled once the tour has started without payment (frees the held seats)
 * Status changes go through BookingService so emails and notifications fire as usual.
 */
export const runBookingLifecycle = async () => {
  const now = new Date();

  const [ended, started] = await Promise.all([
    Tour.find({ endDate: { $lt: now } }).distinct("_id"),
    Tour.find({ startDate: { $lt: now } }).distinct("_id"),
  ]);

  const [toComplete, toCancel] = await Promise.all([
    ended.length ? Booking.find({ tour: { $in: ended }, status: BOOKING_STATUS.CONFIRMED }).select("_id") : [],
    started.length
      ? Booking.find({ tour: { $in: started }, status: { $in: [BOOKING_STATUS.PENDING, BOOKING_STATUS.FAILED] } }).select("_id")
      : [],
  ]);

  let completed = 0;
  let cancelled = 0;
  for (const b of toComplete) {
    try {
      await BookingService.updateBookingStatus(String(b._id), BOOKING_STATUS.COMPLETED, SYSTEM);
      completed++;
    } catch (e) {
      console.error(`Auto-complete failed for booking ${b._id}:`, (e as Error).message);
    }
  }
  for (const b of toCancel) {
    try {
      await BookingService.updateBookingStatus(String(b._id), BOOKING_STATUS.CANCELLED, SYSTEM);
      cancelled++;
    } catch (e) {
      console.error(`Auto-cancel failed for booking ${b._id}:`, (e as Error).message);
    }
  }

  if (completed || cancelled) console.log(`⏱  Booking lifecycle: ${completed} completed, ${cancelled} unpaid cancelled`);
  return { completed, cancelled };
};

let timer: NodeJS.Timeout | null = null;

/** Runs once at startup, then hourly. */
export const startBookingLifecycleJob = () => {
  if (timer) return;
  const run = () => runBookingLifecycle().catch((e) => console.error("Booking lifecycle job failed:", (e as Error).message));
  run();
  timer = setInterval(run, EVERY_MS);
  timer.unref(); // never keeps the process alive on its own
};
