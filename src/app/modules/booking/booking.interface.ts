import {Types} from 'mongoose';

export enum BOOKING_STATUS{
    PENDING = 'pending',
    CONFIRMED = 'confirmed',
    COMPLETED = 'completed',
    CANCELLED = 'cancelled',
    FAILED = 'failed'
}

export interface ICoTraveler {
  name: string;
  age: number;
  gender: "male" | "female" | "other";
  phone?: string;
  /** NID, passport or birth certificate number (optional) */
  idNumber?: string;
}

export interface IBooking {
  user: Types.ObjectId;
  tour: Types.ObjectId;
  payment?: Types.ObjectId;
  /** everyone travelling besides the person who booked (guestCount - 1 people) */
  coTravelers?: ICoTraveler[];
  /** promo code used on this booking */
  coupon?: Types.ObjectId;
  guestCount: number;
  status: BOOKING_STATUS;
  createdAt: Date;
  updatedAt: Date;
}