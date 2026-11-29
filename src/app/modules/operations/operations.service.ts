import httpStatus from "http-status-codes";
import { Types } from "mongoose";
import AppError from "../../errorHelpers/AppError";
import { Booking } from "../booking/booking.model";
import { BOOKING_STATUS } from "../booking/booking.interface";
import { Division } from "../division/division.model";
import { Tour } from "../tour/tour.model";
import { Hotel, HOTEL_STATUSES, Vehicle, VEHICLE_STATUSES, VEHICLE_TYPES } from "./operations.model";

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const TOUR_REF = { path: "tours", select: "title slug startDate endDate" };

/** Keeps only known fields with the right types; throws a readable 400 otherwise. */
const str = (v: unknown, field: string, { required = false, max = 200 } = {}) => {
  if (v === undefined || v === null || v === "") {
    if (required) throw new AppError(httpStatus.BAD_REQUEST, `${field} is required`);
    return undefined;
  }
  const s = String(v).trim();
  if (s.length > max) throw new AppError(httpStatus.BAD_REQUEST, `${field} is too long`);
  return s;
};
const num = (v: unknown, field: string, { required = false, min = 0, max = 1e9 } = {}) => {
  if (v === undefined || v === null || v === "") {
    if (required) throw new AppError(httpStatus.BAD_REQUEST, `${field} is required`);
    return undefined;
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new AppError(httpStatus.BAD_REQUEST, `${field} must be between ${min} and ${max}`);
  return n;
};
const oneOf = <T extends string>(v: unknown, list: readonly T[], field: string, required = false) => {
  if (v === undefined || v === null || v === "") {
    if (required) throw new AppError(httpStatus.BAD_REQUEST, `${field} is required`);
    return undefined;
  }
  if (!list.includes(v as T)) throw new AppError(httpStatus.BAD_REQUEST, `${field} must be one of: ${list.join(", ")}`);
  return v as T;
};
const date = (v: unknown, field: string) => {
  if (v === undefined || v === null || v === "") return v === "" ? null : undefined;
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) throw new AppError(httpStatus.BAD_REQUEST, `${field} is not a valid date`);
  return d;
};
const tourIds = async (v: unknown) => {
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.some((id) => !Types.ObjectId.isValid(String(id)))) throw new AppError(httpStatus.BAD_REQUEST, "tours must be a list of tour ids");
  const ids = [...new Set(v.map(String))];
  if ((await Tour.countDocuments({ _id: { $in: ids } })) !== ids.length) throw new AppError(httpStatus.BAD_REQUEST, "One of the selected tours doesn't exist");
  return ids;
};
const clean = <T extends Record<string, unknown>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

/* --------------------------------- vehicles -------------------------------- */

const vehiclePayload = async (b: Record<string, unknown>, creating: boolean) =>
  clean({
    name: str(b.name, "Name", { required: creating, max: 80 }),
    type: oneOf(b.type, VEHICLE_TYPES, "Type", creating),
    plate: str(b.plate, "Plate", { required: creating, max: 40 }),
    capacity: num(b.capacity, "Seats", { required: creating, min: 1, max: 200 }),
    driverName: str(b.driverName, "Driver", { max: 80 }),
    driverPhone: str(b.driverPhone, "Driver phone", { max: 20 }),
    base: str(b.base, "Base", { required: creating, max: 80 }),
    status: oneOf(b.status, VEHICLE_STATUSES, "Status"),
    nextServiceAt: date(b.nextServiceAt, "Next service"),
    notes: str(b.notes, "Notes", { max: 500 }),
    tours: await tourIds(b.tours),
  });

const listVehicles = async (q: Record<string, string>) => {
  const filter: Record<string, unknown> = {};
  if (q.status && VEHICLE_STATUSES.includes(q.status as never)) filter.status = q.status;
  if (q.type && VEHICLE_TYPES.includes(q.type as never)) filter.type = q.type;
  if (q.searchTerm) {
    const rx = { $regex: escapeRegex(q.searchTerm), $options: "i" };
    filter.$or = [{ name: rx }, { plate: rx }, { driverName: rx }, { base: rx }];
  }
  const [items, byStatus, seats] = await Promise.all([
    Vehicle.find(filter).sort("status name").populate(TOUR_REF),
    Vehicle.aggregate<{ _id: string; count: number }>([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    Vehicle.aggregate<{ total: number }>([{ $group: { _id: null, total: { $sum: "$capacity" } } }]),
  ]);
  return {
    items,
    stats: {
      total: byStatus.reduce((s, b) => s + b.count, 0),
      seats: seats[0]?.total ?? 0,
      byStatus: Object.fromEntries(VEHICLE_STATUSES.map((s) => [s, byStatus.find((b) => b._id === s)?.count ?? 0])),
    },
  };
};

const createVehicle = async (body: Record<string, unknown>) => {
  const data = await vehiclePayload(body, true);
  if (await Vehicle.exists({ plate: data.plate })) throw new AppError(httpStatus.CONFLICT, "A vehicle with this plate already exists");
  return (await Vehicle.create(data)).populate(TOUR_REF);
};

const updateVehicle = async (id: string, body: Record<string, unknown>) => {
  const data = await vehiclePayload(body, false);
  if (data.plate && (await Vehicle.exists({ plate: data.plate, _id: { $ne: id } }))) throw new AppError(httpStatus.CONFLICT, "A vehicle with this plate already exists");
  const v = await Vehicle.findByIdAndUpdate(id, data, { new: true, runValidators: true }).populate(TOUR_REF);
  if (!v) throw new AppError(httpStatus.NOT_FOUND, "Vehicle not found");
  return v;
};

const deleteVehicle = async (id: string) => {
  if (!(await Vehicle.findByIdAndDelete(id))) throw new AppError(httpStatus.NOT_FOUND, "Vehicle not found");
  return null;
};

/** Tours leaving in the next `days` days, with paid travelers vs. the seats of the vehicles assigned. */
const upcomingDepartures = async (days = 30) => {
  const from = new Date();
  const to = new Date(Date.now() + days * 86400000);
  const tours = await Tour.find({ startDate: { $gte: from, $lte: to } }).select("title slug startDate endDate departureLocation maxGuest").sort("startDate").lean();
  const ids = tours.map((t) => t._id);
  const [travelers, vehicles] = await Promise.all([
    Booking.aggregate<{ _id: Types.ObjectId; travelers: number }>([
      { $match: { tour: { $in: ids }, status: { $in: [BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.PENDING] } } },
      { $group: { _id: "$tour", travelers: { $sum: "$guestCount" } } },
    ]),
    Vehicle.find({ tours: { $in: ids } }).select("name type plate capacity status driverName driverPhone tours").lean(),
  ]);
  return tours.map((t) => {
    const assigned = vehicles.filter((v) => v.tours.some((id) => id.equals(t._id)));
    const seats = assigned.filter((v) => v.status !== "maintenance").reduce((s, v) => s + v.capacity, 0);
    const booked = travelers.find((x) => x._id.equals(t._id))?.travelers ?? 0;
    return { ...t, travelers: booked, seats, vehicles: assigned.map((v) => ({ _id: v._id, name: v.name, type: v.type, plate: v.plate, capacity: v.capacity, status: v.status, driverName: v.driverName, driverPhone: v.driverPhone })), covered: seats >= booked && assigned.length > 0 };
  });
};

/* ---------------------------------- hotels --------------------------------- */

const hotelPayload = async (b: Record<string, unknown>, creating: boolean) => {
  let division: string | undefined;
  if (b.division !== undefined) {
    if (!Types.ObjectId.isValid(String(b.division)) || !(await Division.exists({ _id: b.division }))) throw new AppError(httpStatus.BAD_REQUEST, "Choose a division");
    division = String(b.division);
  } else if (creating) throw new AppError(httpStatus.BAD_REQUEST, "Division is required");

  let amenities: string[] | undefined;
  if (b.amenities !== undefined) {
    const list = Array.isArray(b.amenities) ? b.amenities : String(b.amenities).split(",");
    amenities = [...new Set(list.map((a) => String(a).trim()).filter(Boolean))].slice(0, 15);
  }
  const image = str(b.image, "Image URL", { max: 500 });
  if (image && !/^https:\/\//.test(image)) throw new AppError(httpStatus.BAD_REQUEST, "Image must be an https:// URL");

  return clean({
    name: str(b.name, "Name", { required: creating, max: 100 }),
    division,
    location: str(b.location, "Location", { required: creating, max: 120 }),
    stars: num(b.stars, "Stars", { required: creating, min: 1, max: 5 }),
    ratePerNight: num(b.ratePerNight, "Rate per night", { required: creating, min: 0, max: 1e6 }),
    roomsContracted: num(b.roomsContracted, "Rooms", { required: creating, min: 0, max: 1000 }),
    contactName: str(b.contactName, "Contact", { max: 80 }),
    contactPhone: str(b.contactPhone, "Contact phone", { max: 20 }),
    amenities,
    image,
    status: oneOf(b.status, HOTEL_STATUSES, "Status"),
    contractEndsAt: date(b.contractEndsAt, "Contract end"),
    tours: await tourIds(b.tours),
  });
};

const HOTEL_POPULATE = [{ path: "division", select: "name" }, TOUR_REF];

const listHotels = async (q: Record<string, string>) => {
  const filter: Record<string, unknown> = {};
  if (q.status && HOTEL_STATUSES.includes(q.status as never)) filter.status = q.status;
  if (q.division && Types.ObjectId.isValid(q.division)) filter.division = q.division;
  if (q.searchTerm) {
    const rx = { $regex: escapeRegex(q.searchTerm), $options: "i" };
    filter.$or = [{ name: rx }, { location: rx }, { contactName: rx }];
  }
  const soon = new Date(Date.now() + 60 * 86400000);
  const [items, totals] = await Promise.all([
    Hotel.find(filter).sort("-status name").populate(HOTEL_POPULATE),
    Hotel.aggregate<{ total: number; active: number; rooms: number; expiring: number }>([
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          active: { $sum: { $cond: [{ $eq: ["$status", "active"] }, 1, 0] } },
          rooms: { $sum: { $cond: [{ $eq: ["$status", "active"] }, "$roomsContracted", 0] } },
          expiring: { $sum: { $cond: [{ $and: [{ $ne: ["$contractEndsAt", null] }, { $lte: ["$contractEndsAt", soon] }] }, 1, 0] } },
        },
      },
    ]),
  ]);
  return { items, stats: totals[0] ? { total: totals[0].total, active: totals[0].active, rooms: totals[0].rooms, expiringSoon: totals[0].expiring } : { total: 0, active: 0, rooms: 0, expiringSoon: 0 } };
};

const createHotel = async (body: Record<string, unknown>) => {
  const data = await hotelPayload(body, true);
  if (await Hotel.exists({ name: data.name })) throw new AppError(httpStatus.CONFLICT, "A hotel with this name already exists");
  return (await Hotel.create(data)).populate(HOTEL_POPULATE);
};

const updateHotel = async (id: string, body: Record<string, unknown>) => {
  const data = await hotelPayload(body, false);
  if (data.name && (await Hotel.exists({ name: data.name, _id: { $ne: id } }))) throw new AppError(httpStatus.CONFLICT, "A hotel with this name already exists");
  const h = await Hotel.findByIdAndUpdate(id, data, { new: true, runValidators: true }).populate(HOTEL_POPULATE);
  if (!h) throw new AppError(httpStatus.NOT_FOUND, "Hotel not found");
  return h;
};

const deleteHotel = async (id: string) => {
  if (!(await Hotel.findByIdAndDelete(id))) throw new AppError(httpStatus.NOT_FOUND, "Hotel not found");
  return null;
};

/* ------------------------- public: shown on the tour page ------------------------ */

/** Where travelers stay and how they travel on a tour (active hotels, vehicle types only). */
const tourLogistics = async (tourId: Types.ObjectId | string) => {
  const [stays, transport] = await Promise.all([
    Hotel.find({ tours: tourId, status: "active" }).select("name stars location image amenities").lean(),
    Vehicle.find({ tours: tourId }).distinct("type"),
  ]);
  return { stays, transport };
};

export const OperationsService = {
  listVehicles,
  createVehicle,
  updateVehicle,
  deleteVehicle,
  upcomingDepartures,
  listHotels,
  createHotel,
  updateHotel,
  deleteHotel,
  tourLogistics,
};
