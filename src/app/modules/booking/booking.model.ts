import { model, Schema } from "mongoose";
import { IBooking, BOOKING_STATUS } from "./booking.interface";

const bookingSchema = new Schema<IBooking>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    tour: {
      type: Schema.Types.ObjectId,
      ref: "Tour",
      required: true,
    },
    payment: {
      type: Schema.Types.ObjectId,
      ref: "Payment",
    },
    status: {
      type: String,
      enum: Object.values(BOOKING_STATUS),
      default: BOOKING_STATUS.PENDING,
    },
    coupon: { type: Schema.Types.ObjectId, ref: "Coupon", index: true },
    coTravelers: [
      {
        _id: false,
        name: { type: String, required: true, trim: true, maxlength: 80 },
        age: { type: Number, required: true, min: 0, max: 110 },
        gender: { type: String, enum: ["male", "female", "other"], required: true },
        phone: { type: String, trim: true, maxlength: 20 },
        idNumber: { type: String, trim: true, maxlength: 30 },
      },
    ],
    guestCount: {
      type: Number,
      required: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);


export const Booking = model<IBooking>("Booking", bookingSchema);
