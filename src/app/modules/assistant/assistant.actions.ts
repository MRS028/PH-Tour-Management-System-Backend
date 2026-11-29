/**
 * Action tools for the assistant. None of these change anything: each one checks that the
 * action is possible right now and returns a *proposal*. The chat shows the proposal as a card
 * and the traveler confirms it with a button, which calls the normal, authenticated API.
 */
import { Types } from "mongoose";
import { Booking } from "../booking/booking.model";
import { BOOKING_STATUS } from "../booking/booking.interface";
import { INQUIRY_TOPICS } from "../inquiry/inquiry.model";
import { Tour } from "../tour/tour.model";
import { User } from "../user/user.model";
import { CouponService, priceBooking } from "../coupon/coupon.service";

export type AssistantAction =
  | { type: "signin"; reason: string }
  | { type: "book"; tourId: string; slug: string; title: string; travelers: number; pricePerPerson: number; subtotal: number; discount: number; couponCode?: string; total: number; startDate?: string; seatsLeft: number | null }
  | { type: "pay"; bookingId: string; reference: string; title: string; amount: number }
  | { type: "cancel"; bookingId: string; reference: string; title: string }
  | { type: "profile"; userId: string; phone?: string; address?: string }
  | { type: "message"; topic: (typeof INQUIRY_TOPICS)[number]; message: string; name: string; email: string };

export interface ActionContext {
  userId?: string;
  actions: AssistantAction[];
}

export const ACTION_TOOL_DEFINITIONS = [
  {
    type: "function",
    function: {
      name: "list_offers",
      description: "Current public promo codes and discounts (code, discount, minimum spend, which tours, end date). Use when the traveler asks about offers, discounts or promo codes, or to suggest a code before booking.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "get_my_account",
      description: "Whether the traveler is signed in, their name, whether their email is verified and whether their phone and address are filled in (both are needed to book).",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "prepare_booking",
      description:
        "Prepare a booking for the signed-in traveler. Checks the tour, dates, seats and price, then shows the traveler a 'Confirm & pay' button. Nothing is booked until they press it. Use after the traveler clearly says which tour and how many people.",
      parameters: {
        type: "object",
        properties: {
          slug: { type: "string", description: "Tour slug from search_tours." },
          travelers: { type: "number", description: "Number of travelers, 1–10." },
          coupon_code: { type: "string", description: "Optional promo code the traveler gave or accepted (from list_offers)." },
        },
        required: ["slug", "travelers"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "prepare_payment",
      description: "Show a 'Pay now' button for one of the traveler's unpaid (pending or failed) bookings. Use the reference from get_my_bookings, e.g. BK-1A2B3C.",
      parameters: { type: "object", properties: { reference: { type: "string" } }, required: ["reference"] },
    },
  },
  {
    type: "function",
    function: {
      name: "prepare_cancellation",
      description: "Show a 'Cancel booking' button for one of the traveler's unpaid bookings. Paid bookings can't be cancelled here — suggest prepare_message to ask for a refund.",
      parameters: { type: "object", properties: { reference: { type: "string" } }, required: ["reference"] },
    },
  },
  {
    type: "function",
    function: {
      name: "prepare_profile_update",
      description: "Show a button that saves the traveler's phone number and/or address (needed before booking). Only use values the traveler typed.",
      parameters: {
        type: "object",
        properties: {
          phone: { type: "string", description: "Bangladeshi mobile number, e.g. 01712345678." },
          address: { type: "string", description: "Postal address." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "prepare_message",
      description: "Draft a message to TourPro's planners (custom trips, group quotes, refunds for paid bookings, special requests). Shows a 'Send' button.",
      parameters: {
        type: "object",
        properties: {
          topic: { type: "string", enum: [...INQUIRY_TOPICS] },
          message: { type: "string", description: "The message in the traveler's words, 20–2000 characters, with the details they gave." },
          name: { type: "string", description: "Only needed if the traveler isn't signed in." },
          email: { type: "string", description: "Only needed if the traveler isn't signed in." },
        },
        required: ["topic", "message"],
      },
    },
  },
] as const;

const ACTION_NAMES = new Set(ACTION_TOOL_DEFINITIONS.map((t) => t.function.name));
export const isActionTool = (name: string) => ACTION_NAMES.has(name as never);

const ref = (id: Types.ObjectId | string) => `BK-${String(id).slice(-6).toUpperCase()}`;
const BD_PHONE = /^(?:\+?88)?01[3-9]\d{8}$/;

const signinNeeded = (ctx: ActionContext, reason: string) => {
  ctx.actions.push({ type: "signin", reason });
  return { error: `The traveler must sign in first (${reason}). A sign-in button is shown to them.` };
};

const findMyBooking = async (userId: string, reference: unknown) => {
  const suffix = String(reference ?? "").trim().toUpperCase().replace(/^BK-?/, "");
  if (!/^[0-9A-F]{6}$/.test(suffix)) return null;
  const mine = await Booking.find({ user: userId }).populate<{ tour: { title: string } }>("tour", "title").populate<{ payment: { amount: number } }>("payment", "amount");
  return mine.find((b) => String(b._id).toUpperCase().endsWith(suffix)) ?? null;
};

export const runActionTool = async (name: string, args: Record<string, unknown>, ctx: ActionContext) => {
  switch (name) {
    case "list_offers": {
      const offers = await CouponService.publicOffers();
      return {
        offers: offers.map((o) => ({
          code: o.code,
          title: o.title,
          discount: o.type === "percent" ? `${o.value}% off${o.maxDiscount ? ` (max ${o.maxDiscount} BDT)` : ""}` : `${o.value} BDT off`,
          minimum_booking_bdt: o.minSpend ?? null,
          applies_to: (o.tours as unknown as { title: string }[]).length
            ? (o.tours as unknown as { title: string; slug: string }[]).map((t) => ({ title: t.title, url: `/tours/${t.slug}` }))
            : (o.divisions as unknown as { name: string }[]).length
              ? (o.divisions as unknown as { name: string }[]).map((d) => `${d.name} tours`)
              : "every tour",
          ends: o.endsAt ? new Date(o.endsAt).toISOString().slice(0, 10) : null,
        })),
        page: "/offers",
      };
    }

    case "get_my_account": {
      if (!ctx.userId) return { signed_in: false, note: "Ask them to sign in to book or manage bookings." };
      const u = await User.findById(ctx.userId).select("name email isVerified phone address isActive");
      if (!u) return { signed_in: false };
      return {
        signed_in: true,
        name: u.name,
        email_verified: !!u.isVerified,
        has_phone: !!u.phone,
        has_address: !!u.address,
        can_book: !!u.phone && !!u.address && u.isActive === "ACTIVE",
        account_status: u.isActive,
      };
    }

    case "prepare_booking": {
      if (!ctx.userId) return signinNeeded(ctx, "to book a tour");
      const travelers = Number(args.travelers);
      if (!Number.isInteger(travelers) || travelers < 1 || travelers > 10) return { error: "Travelers must be a whole number from 1 to 10. For bigger groups, use prepare_message." };
      const user = await User.findById(ctx.userId).select("phone address isActive");
      if (!user || user.isActive !== "ACTIVE") return { error: "This account can't book right now. Suggest contacting us." };
      if (!user.phone || !user.address) return { error: "Phone and address are missing from the profile. Ask for them, then use prepare_profile_update before booking." };

      const tour = await Tour.findOne({ slug: String(args.slug ?? "") }).select("title slug costFrom startDate maxGuest");
      if (!tour) return { error: "No tour with that slug. Use search_tours." };
      if (!tour.costFrom) return { error: "This tour isn't bookable yet (no price)." };
      if (tour.startDate && tour.startDate.getTime() < Date.now()) return { error: "This tour has already departed." };

      let seatsLeft: number | null = null;
      if (tour.maxGuest) {
        const [taken] = await Booking.aggregate<{ seats: number }>([
          { $match: { tour: tour._id, status: { $in: [BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED] } } },
          { $group: { _id: null, seats: { $sum: "$guestCount" } } },
        ]);
        seatsLeft = Math.max(0, tour.maxGuest - (taken?.seats ?? 0));
        if (travelers > seatsLeft) return { error: seatsLeft ? `Only ${seatsLeft} seat(s) left on this tour.` : "This tour is fully booked." };
      }

      // same pricing as the real booking; an invalid code is reported back instead of silently dropped
      const code = args.coupon_code ? String(args.coupon_code) : undefined;
      let priced;
      try {
        priced = await priceBooking({ tourId: String(tour._id), guestCount: travelers, userId: ctx.userId, code });
      } catch (e) {
        return { error: `Promo code problem: ${(e as Error).message}. Ask whether to book without it.` };
      }
      const action = {
        type: "book" as const,
        tourId: String(tour._id),
        slug: tour.slug ?? "",
        title: tour.title,
        travelers,
        pricePerPerson: tour.costFrom,
        subtotal: priced.subtotal,
        discount: priced.discount,
        couponCode: priced.coupon?.code,
        total: priced.total,
        startDate: tour.startDate?.toISOString(),
        seatsLeft,
      };
      ctx.actions.push(action);
      return { ready: true, ...action, note: "A 'Confirm & pay' button is now shown. Tell the traveler to press it; payment happens on SSLCommerz. Do not say it's booked." };
    }

    case "prepare_payment":
    case "prepare_cancellation": {
      if (!ctx.userId) return signinNeeded(ctx, "to manage bookings");
      const booking = await findMyBooking(ctx.userId, args.reference);
      if (!booking) return { error: "No booking with that reference on this account. Use get_my_bookings." };
      if (booking.status !== BOOKING_STATUS.PENDING && booking.status !== BOOKING_STATUS.FAILED) {
        return { error: `This booking is ${booking.status}. ${booking.status === BOOKING_STATUS.CONFIRMED ? "Paid bookings need a refund from the team — offer prepare_message." : ""}` };
      }
      const base = { bookingId: String(booking._id), reference: ref(booking._id), title: booking.tour?.title ?? "Tour" };
      if (name === "prepare_payment") {
        const action = { type: "pay" as const, ...base, amount: booking.payment?.amount ?? 0 };
        ctx.actions.push(action);
        return { ready: true, ...action, note: "A 'Pay now' button is shown." };
      }
      ctx.actions.push({ type: "cancel", ...base });
      return { ready: true, ...base, note: "A 'Cancel booking' button is shown. Nothing is cancelled until they press it." };
    }

    case "prepare_profile_update": {
      if (!ctx.userId) return signinNeeded(ctx, "to update the profile");
      const phone = args.phone ? String(args.phone).replace(/[\s-]/g, "") : undefined;
      const address = args.address ? String(args.address).trim().slice(0, 200) : undefined;
      if (!phone && !address) return { error: "Give a phone number or an address." };
      if (phone && !BD_PHONE.test(phone)) return { error: "That doesn't look like a Bangladeshi mobile number (01XXXXXXXXX)." };
      if (address && address.length < 5) return { error: "The address is too short." };
      ctx.actions.push({ type: "profile", userId: ctx.userId, phone, address });
      return { ready: true, phone, address, note: "A 'Save to my profile' button is shown." };
    }

    case "prepare_message": {
      const topic = INQUIRY_TOPICS.includes(args.topic as never) ? (args.topic as (typeof INQUIRY_TOPICS)[number]) : "Something else";
      const message = String(args.message ?? "").trim().slice(0, 2000);
      if (message.length < 20) return { error: "The message needs a bit more detail (at least 20 characters)." };
      let nameV = String(args.name ?? "").trim();
      let email = String(args.email ?? "").trim().toLowerCase();
      if (ctx.userId) {
        const u = await User.findById(ctx.userId).select("name email");
        nameV = u?.name ?? nameV;
        email = u?.email ?? email;
      }
      if (nameV.length < 2 || !/^\S+@\S+\.\S+$/.test(email)) return { error: "Ask for the traveler's name and email address first (they're not signed in)." };
      ctx.actions.push({ type: "message", topic, message, name: nameV, email });
      return { ready: true, topic, note: "A 'Send message' button is shown." };
    }
  }
  return { error: `Unknown tool ${name}` };
};
