import { Types } from "mongoose";


export interface ITourType{
    name: string;
    slug: string;
}
export interface ITour {
  title: string;
  slug: string;
  thumbnail: string;
  description?: string;
  images: string[];
  location?: string;
  costFrom?: number;
  startDate?: Date;
  departureLocation?: string;
  arrivalLocation?: string;
  endDate?: Date;
  included?: string[];
  excluded?: string[];
  amenities?: string[];
  tourPlan?: string[];
  maxGuest?: number;
  minAge?: number;
  ratingAvg?: number;
  ratingCount?: number;
  guides?: Types.ObjectId[];
  division: Types.ObjectId;
  tourType: Types.ObjectId;
}