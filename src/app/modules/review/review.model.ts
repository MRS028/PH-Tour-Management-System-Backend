import { model, Schema, Types } from "mongoose";

export enum REVIEW_STATUS {
  PUBLISHED = "published",
  HIDDEN = "hidden",
}

export interface IReview {
  user: Types.ObjectId;
  tour: Types.ObjectId;
  booking: Types.ObjectId;
  rating: number;
  comment: string;
  status: REVIEW_STATUS;
  reply?: { message: string; repliedAt: Date };
  createdAt?: Date;
  updatedAt?: Date;
}

const reviewSchema = new Schema<IReview>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tour: { type: Schema.Types.ObjectId, ref: "Tour", required: true, index: true },
    // one review per booking
    booking: { type: Schema.Types.ObjectId, ref: "Booking", required: true, unique: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, required: true, trim: true, maxlength: 1500 },
    status: { type: String, enum: Object.values(REVIEW_STATUS), default: REVIEW_STATUS.PUBLISHED, index: true },
    reply: {
      message: { type: String, trim: true, maxlength: 1000 },
      repliedAt: { type: Date },
    },
  },
  { timestamps: true, versionKey: false },
);

export const Review = model<IReview>("Review", reviewSchema);
