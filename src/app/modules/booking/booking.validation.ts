import { z } from "zod";
import { BOOKING_STATUS } from "./booking.interface";

export const createBookingZodSchema = z.object({
    tour: z.string(),
    guestCount: z.number().int().positive(),
    couponCode: z.string().trim().max(20).optional(),
    coTravelers: z
      .array(
        z.object({
          name: z.string().trim().min(2, "Each co-traveler needs a name").max(80),
          age: z.number().int().min(0).max(110),
          gender: z.enum(["male", "female", "other"]),
          phone: z.string().trim().regex(/^(?:\+?88)?01[3-9]\d{8}$/, "Co-traveler phone must be a Bangladeshi mobile number").optional().or(z.literal("")),
          idNumber: z.string().trim().max(30).optional(),
        }),
      )
      .max(9)
      .optional(),

});

export const updateBookingStatusZodSchema = z.object({
    status: z.enum(Object.values(BOOKING_STATUS) as [string]),
});