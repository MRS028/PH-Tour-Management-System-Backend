import { model, Schema, Types } from "mongoose";

/* --------------------------------- vehicles -------------------------------- */

export const VEHICLE_TYPES = ["AC coach", "Non-AC bus", "Microbus", "Jeep (chander gari)", "Launch cabin", "Speedboat", "Sedan"] as const;
export const VEHICLE_STATUSES = ["available", "on_trip", "maintenance"] as const;

export interface IVehicle {
  name: string;
  type: (typeof VEHICLE_TYPES)[number];
  plate: string;
  capacity: number;
  driverName?: string;
  driverPhone?: string;
  base: string;
  status: (typeof VEHICLE_STATUSES)[number];
  nextServiceAt?: Date;
  notes?: string;
  /** tours this vehicle usually runs */
  tours: Types.ObjectId[];
}

const vehicleSchema = new Schema<IVehicle>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    type: { type: String, enum: VEHICLE_TYPES, required: true },
    plate: { type: String, required: true, trim: true, maxlength: 40, unique: true },
    capacity: { type: Number, required: true, min: 1, max: 200 },
    driverName: { type: String, trim: true, maxlength: 80 },
    driverPhone: { type: String, trim: true, maxlength: 20 },
    base: { type: String, required: true, trim: true, maxlength: 80 },
    status: { type: String, enum: VEHICLE_STATUSES, default: "available", index: true },
    nextServiceAt: { type: Date },
    notes: { type: String, trim: true, maxlength: 500 },
    tours: [{ type: Schema.Types.ObjectId, ref: "Tour", index: true }],
  },
  { timestamps: true, versionKey: false },
);

export const Vehicle = model<IVehicle>("Vehicle", vehicleSchema);

/* ---------------------------------- hotels --------------------------------- */

export const HOTEL_STATUSES = ["active", "paused"] as const;

export interface IHotel {
  name: string;
  division: Types.ObjectId;
  location: string;
  stars: number;
  ratePerNight: number;
  roomsContracted: number;
  contactName?: string;
  contactPhone?: string;
  amenities: string[];
  image?: string;
  status: (typeof HOTEL_STATUSES)[number];
  contractEndsAt?: Date;
  /** tours that stay here */
  tours: Types.ObjectId[];
}

const hotelSchema = new Schema<IHotel>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100, unique: true },
    division: { type: Schema.Types.ObjectId, ref: "Division", required: true, index: true },
    location: { type: String, required: true, trim: true, maxlength: 120 },
    stars: { type: Number, required: true, min: 1, max: 5 },
    ratePerNight: { type: Number, required: true, min: 0 },
    roomsContracted: { type: Number, required: true, min: 0, max: 1000 },
    contactName: { type: String, trim: true, maxlength: 80 },
    contactPhone: { type: String, trim: true, maxlength: 20 },
    amenities: [{ type: String, trim: true, maxlength: 40 }],
    image: { type: String, trim: true },
    status: { type: String, enum: HOTEL_STATUSES, default: "active", index: true },
    contractEndsAt: { type: Date },
    tours: [{ type: Schema.Types.ObjectId, ref: "Tour", index: true }],
  },
  { timestamps: true, versionKey: false },
);

export const Hotel = model<IHotel>("Hotel", hotelSchema);
