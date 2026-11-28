/* eslint-disable no-console */
/**
 * Seeds divisions, tour types and tour plans.
 * Safe to run many times: anything that already exists (matched by name/title) is skipped.
 *
 *   npm run seed:tours
 *   npm run seed:tours -- --fresh   (re-creates only the tours listed in tours.data.ts)
 */
import mongoose from "mongoose";
import { envVars } from "../app/config/env";
import { Division } from "../app/modules/division/division.model";
import { Tour, TourType } from "../app/modules/tour/tour.model";
import { seedDivisions, seedTourTypes, seedTours } from "./data/tours.data";

const seed = async () => {
  await mongoose.connect(envVars.DB_URL);
  console.log("Connected to MongoDB");

  // divisions
  const divisionIds = new Map<string, mongoose.Types.ObjectId>();
  for (const d of seedDivisions) {
    const existing = await Division.findOne({ name: d.name });
    const doc = existing ?? (await Division.create(d));
    divisionIds.set(d.name, doc._id);
    console.log(`${existing ? "exists " : "created"}  division  ${d.name}`);
  }

  // tour types
  const typeIds = new Map<string, mongoose.Types.ObjectId>();
  for (const name of seedTourTypes) {
    const existing = await TourType.findOne({ name });
    const doc = existing ?? (await TourType.create({ name }));
    typeIds.set(name, doc._id);
    console.log(`${existing ? "exists " : "created"}  tour type ${name}`);
  }

  // tours
  if (process.argv.includes("--fresh")) {
    const { deletedCount } = await Tour.deleteMany({ title: { $in: seedTours.map((t) => t.title) } });
    console.log(`removed  ${deletedCount} previously seeded tours`);
  }

  let created = 0;
  for (const t of seedTours) {
    if (await Tour.exists({ title: t.title })) {
      console.log(`exists   tour      ${t.title}`);
      continue;
    }
    const division = divisionIds.get(t.division);
    const tourType = typeIds.get(t.tourType);
    if (!division || !tourType) throw new Error(`Missing division or type for "${t.title}"`);

    await Tour.create({
      ...t,
      thumbnail: t.images[0],
      startDate: new Date(t.startDate),
      endDate: new Date(t.endDate),
      division,
      tourType,
    });
    created++;
    console.log(`created  tour      ${t.title}`);
  }

  const total = await Tour.countDocuments();
  console.log(`\nDone. ${created} new tours added, ${total} tours in the database.`);
};

seed()
  .catch((error) => {
    console.error("Seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
