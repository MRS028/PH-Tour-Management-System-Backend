import httpStatus from "http-status-codes";
import { deleteFromCloudinary } from "../../config/cloudinary.config";
import AppError from "../../errorHelpers/AppError";
import { QueryBuilder } from "../../utils/QueryBuilder";
import { Tour } from "../tour/tour.model";
import { divisionSearchableFields } from "./division.constant";
import { IDivision } from "./division.interface";
import { Division } from "./division.model";

const createDivision = async (payload: IDivision) => {
  if (await Division.exists({ name: payload.name })) {
    throw new AppError(httpStatus.BAD_REQUEST, "A division with this name already exists");
  }
  if (!payload.thumbnail) {
    throw new AppError(httpStatus.BAD_REQUEST, "Upload a thumbnail image (field name: file)");
  }
  return Division.create(payload);
};

const getAllDivisions = async (query: Record<string, string>) => {
  const queryBuilder = new QueryBuilder(Division.find(), query);
  const divisions = queryBuilder.search(divisionSearchableFields).filter().sort().fields().paginate();
  const [docs, meta] = await Promise.all([divisions.build(), queryBuilder.getMeta()]);

  // number of tours in each division, plus the cheapest price — used on the destinations page
  const stats = await Tour.aggregate<{ _id: unknown; count: number; minPrice: number }>([
    { $group: { _id: "$division", count: { $sum: 1 }, minPrice: { $min: "$costFrom" } } },
  ]);
  const statMap = new Map(stats.map((s) => [String(s._id), s]));
  const data = docs.map((d) => {
    const s = statMap.get(String(d._id));
    return { ...d.toObject(), tourCount: s?.count ?? 0, minPrice: s?.minPrice ?? null };
  });

  return { data, meta };
};

const getSingleDivision = async (slug: string) => {
  const division = await Division.findOne({ slug });
  if (!division) {
    throw new AppError(httpStatus.NOT_FOUND, "Division not found");
  }
  return division;
};

const updateDivision = async (id: string, payload: Partial<IDivision>) => {
  const existingDivision = await Division.findById(id);
  if (!existingDivision) {
    throw new AppError(httpStatus.NOT_FOUND, "Division not found");
  }

  // only check for duplicates when the name actually changes
  if (payload.name && payload.name !== existingDivision.name && (await Division.exists({ name: payload.name, _id: { $ne: id } }))) {
    throw new AppError(httpStatus.BAD_REQUEST, "A division with this name already exists");
  }

  const update = { ...payload };
  if (!update.thumbnail) delete update.thumbnail; // no new file → keep the old image

  const updatedDivision = await Division.findByIdAndUpdate(id, update, { new: true, runValidators: true });

  if (update.thumbnail && existingDivision.thumbnail && update.thumbnail !== existingDivision.thumbnail) {
    await deleteFromCloudinary(existingDivision.thumbnail);
  }
  return updatedDivision;
};

const deleteDivision = async (id: string) => {
  const division = await Division.findById(id);
  if (!division) {
    throw new AppError(httpStatus.NOT_FOUND, "Division not found");
  }

  const tours = await Tour.countDocuments({ division: id });
  if (tours > 0) {
    throw new AppError(httpStatus.CONFLICT, `${tours} tour(s) belong to this division. Move or delete them first.`);
  }

  await division.deleteOne();
  if (division.thumbnail) {
    await deleteFromCloudinary(division.thumbnail);
  }
  return null;
};

export const DivisionService = {
  createDivision,
  getAllDivisions,
  getSingleDivision,
  updateDivision,
  deleteDivision,
};
