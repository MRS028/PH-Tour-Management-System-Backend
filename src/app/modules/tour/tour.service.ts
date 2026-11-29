import httpStatus from "http-status-codes";
import { deleteFromCloudinary } from "../../config/cloudinary.config";
import AppError from "../../errorHelpers/AppError";
import { QueryBuilder } from "../../utils/QueryBuilder";
import { Booking } from "../booking/booking.model";
import { BOOKING_STATUS } from "../booking/booking.interface";
import { Division } from "../division/division.model";
import { tourSearchableFields } from "./tour.constant";
import { ITour } from "./tour.interface";
import { Tour, TourType } from "./tour.model";
import { OperationsService } from "../operations/operations.service";

const POPULATE = [
  { path: "division", select: "name slug thumbnail" },
  { path: "tourType", select: "name" },
  { path: "guides", select: "name picture" },
];

const assertRefsExist = async (division?: unknown, tourType?: unknown) => {
  if (division && !(await Division.exists({ _id: division }))) {
    throw new AppError(httpStatus.BAD_REQUEST, "Selected division does not exist");
  }
  if (tourType && !(await TourType.exists({ _id: tourType }))) {
    throw new AppError(httpStatus.BAD_REQUEST, "Selected tour type does not exist");
  }
};

/* --------------------------------- Tours --------------------------------- */

const createTour = async (payload: ITour) => {
  if (await Tour.exists({ title: payload.title })) {
    throw new AppError(httpStatus.BAD_REQUEST, "A tour with this title already exists");
  }
  await assertRefsExist(payload.division, payload.tourType);

  const tour = await Tour.create({
    ...payload,
    // first uploaded image doubles as the card thumbnail
    thumbnail: payload.thumbnail ?? payload.images?.[0],
  });
  return tour.populate(POPULATE);
};

/**
 * Supports QueryBuilder params (searchTerm, sort, fields, page, limit, exact filters like
 * division=<id>&tourType=<id>) plus minPrice / maxPrice for a cost range.
 */
const getAllTours = async (query: Record<string, string>) => {
  const { minPrice, maxPrice, ...rest } = query;
  const priceFilter: Record<string, number> = {};
  if (minPrice) priceFilter.$gte = Number(minPrice);
  if (maxPrice) priceFilter.$lte = Number(maxPrice);

  const queryBuilder = new QueryBuilder(
    Tour.find(Object.keys(priceFilter).length ? { costFrom: priceFilter } : {}).populate(POPULATE),
    rest,
  );

  const tours = queryBuilder.search(tourSearchableFields).filter().sort().fields().paginate();

  const [data, meta] = await Promise.all([tours.build(), queryBuilder.getMeta()]);
  return { data, meta };
};

/** Seats held by pending + confirmed bookings (same rule as booking creation). */
const seatsTaken = async (tourId: unknown) => {
  const [taken] = await Booking.aggregate<{ seats: number }>([
    { $match: { tour: tourId, status: { $in: [BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED] } } },
    { $group: { _id: null, seats: { $sum: "$guestCount" } } },
  ]);
  return taken?.seats ?? 0;
};

const getSingleTour = async (slug: string) => {
  const tour = await Tour.findOne({ slug }).populate(POPULATE);
  if (!tour) {
    throw new AppError(httpStatus.NOT_FOUND, "Tour not found");
  }
  const [seatsBooked, logistics] = await Promise.all([seatsTaken(tour._id), OperationsService.tourLogistics(tour._id)]);
  return {
    ...tour.toObject(),
    ...logistics, // stays (partner hotels) + transport (vehicle types)
    seatsBooked,
    // null = no group-size limit
    seatsLeft: tour.maxGuest ? Math.max(0, tour.maxGuest - seatsBooked) : null,
  };
};

const updateTour = async (id: string, payload: Partial<ITour> & { deleteImages?: string[] }) => {
  const existingTour = await Tour.findById(id);
  if (!existingTour) {
    throw new AppError(httpStatus.NOT_FOUND, "Tour not found");
  }
  if (payload.title && payload.title !== existingTour.title && (await Tour.exists({ title: payload.title, _id: { $ne: id } }))) {
    throw new AppError(httpStatus.BAD_REQUEST, "A tour with this title already exists");
  }
  await assertRefsExist(payload.division, payload.tourType);

  const { deleteImages = [], ...update } = payload;

  // keep existing images, add newly uploaded ones, drop the ones marked for deletion
  const kept = existingTour.images.filter((url) => !deleteImages.includes(url));
  const images = [...kept, ...(update.images ?? [])];
  if (images.length === 0) {
    throw new AppError(httpStatus.BAD_REQUEST, "A tour needs at least one image");
  }

  const updatedTour = await Tour.findByIdAndUpdate(
    id,
    {
      ...update,
      images,
      thumbnail: images.includes(existingTour.thumbnail) ? existingTour.thumbnail : images[0],
    },
    { new: true, runValidators: true },
  ).populate(POPULATE);

  if (deleteImages.length) {
    await Promise.all(deleteImages.map((url) => deleteFromCloudinary(url)));
  }
  return updatedTour;
};

const deleteTour = async (id: string) => {
  const tour = await Tour.findById(id);
  if (!tour) {
    throw new AppError(httpStatus.NOT_FOUND, "Tour not found");
  }

  const activeBookings = await Booking.countDocuments({
    tour: id,
    status: { $in: [BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED] },
  });
  if (activeBookings > 0) {
    throw new AppError(
      httpStatus.CONFLICT,
      `This tour has ${activeBookings} active booking(s). Cancel or complete them before deleting.`,
    );
  }

  await tour.deleteOne();
  await Promise.all(tour.images.map((url) => deleteFromCloudinary(url)));
  return null;
};

/* ------------------------------- Tour types ------------------------------- */

const createTourType = async (name: string) => {
  if (await TourType.exists({ name })) {
    throw new AppError(httpStatus.BAD_REQUEST, "Tour type already exists");
  }
  return TourType.create({ name });
};

const getAllTourTypes = async (query: Record<string, string>) => {
  const queryBuilder = new QueryBuilder(TourType.find(), query);
  const tourTypes = queryBuilder.search(["name"]).filter().sort().fields().paginate();
  const [types, meta] = await Promise.all([tourTypes.build(), queryBuilder.getMeta()]);

  // how many tours use each type (handy for filters and the admin table)
  const counts = await Tour.aggregate<{ _id: unknown; count: number }>([{ $group: { _id: "$tourType", count: { $sum: 1 } } }]);
  const countMap = new Map(counts.map((c) => [String(c._id), c.count]));
  const data = types.map((t) => ({ ...t.toObject(), tourCount: countMap.get(String(t._id)) ?? 0 }));

  return { data, meta };
};

const getSingleTourType = async (id: string) => {
  const tourType = await TourType.findById(id);
  if (!tourType) {
    throw new AppError(httpStatus.NOT_FOUND, "Tour type not found");
  }
  return tourType;
};

const updateTourType = async (id: string, name: string) => {
  if (!(await TourType.exists({ _id: id }))) {
    throw new AppError(httpStatus.NOT_FOUND, "Tour type not found");
  }
  if (await TourType.exists({ name, _id: { $ne: id } })) {
    throw new AppError(httpStatus.BAD_REQUEST, "Tour type already exists");
  }
  return TourType.findByIdAndUpdate(id, { name }, { new: true, runValidators: true });
};

const deleteTourType = async (id: string) => {
  if (!(await TourType.exists({ _id: id }))) {
    throw new AppError(httpStatus.NOT_FOUND, "Tour type not found");
  }
  const used = await Tour.countDocuments({ tourType: id });
  if (used > 0) {
    throw new AppError(httpStatus.CONFLICT, `${used} tour(s) use this type. Move them to another type first.`);
  }
  await TourType.findByIdAndDelete(id);
  return null;
};

export const TourService = {
  createTour,
  createTourType,
  deleteTourType,
  updateTourType,
  getAllTourTypes,
  getSingleTourType,
  getSingleTour,
  getAllTours,
  updateTour,
  deleteTour,
};
