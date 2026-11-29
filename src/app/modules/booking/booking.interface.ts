import {Types} from 'mongoose';

export enum BOOKING_STATUS{
    PENDING = 'pending',
    CONFIRMED = 'confirmed',
    COMPLETED = 'completed',
    CANCELLED = 'cancelled',
    FAILED = 'failed'
}

export interface IBooking {
  user: Types.ObjectId;
  tour: Types.ObjectId;
  payment?: Types.ObjectId;
  /** promo code used on this booking */
  coupon?: Types.ObjectId;
  guestCount: number;
  status: BOOKING_STATUS;
  createdAt: Date;
  updatedAt: Date;
}