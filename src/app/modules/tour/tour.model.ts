import { slugify } from "../../utils/slugify";
import { model, Schema } from "mongoose";
import { ITour, ITourType } from "./tour.interface";

const tourTypeSchema = new Schema<ITourType>(
  {
    name: { type: String, required: true, unique: true },
  },
  {
    timestamps: true,
  },
);

export const TourType = model<ITourType>("TourType", tourTypeSchema);

const tourSchema = new Schema<ITour>(
  {
    title: { type: String, required: true },
    slug: { type: String,  unique: true },
    thumbnail: { type: String },
    description: { type: String },
    images: { type: [String], required: true },
    location: { type: String },
    costFrom: { type: Number },
    startDate: { type: Date },
    endDate: { type: Date },
    departureLocation: { type: String },
    arrivalLocation: { type: String },
    included: { type: [String] },
    excluded: { type: [String] },
    amenities: { type: [String] },
    tourPlan: { type: [String] },
    maxGuest: { type: Number },
    minAge: { type: Number },
    // kept in sync by the review module (published reviews only)
    ratingAvg: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
    // users with the GUIDE role leading this tour
    guides: [{ type: Schema.Types.ObjectId, ref: "User" }],
    division: { type: Schema.Types.ObjectId, ref: "Division", required: true },
    tourType: { type: Schema.Types.ObjectId, ref: "TourType", required: true },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

tourSchema.pre("save", async function (next) {
  if (this.isModified("title") || this.isNew) {
    const baseSlug = slugify(this.title);
    let slug = `${baseSlug}-tour`;
    let counter = 0;
    // ignore this tour itself when checking for duplicates
    while (await Tour.exists({ slug, _id: { $ne: this._id } })) {
      slug = `${baseSlug}-tour-${counter++}`;
    }
    this.slug = slug;
  }
  next();
});

tourSchema.pre("findOneAndUpdate", async function (next) {
  const update = this.getUpdate() as Partial<ITour>;
   if (update.title) {
        const baseSlug = slugify(update.title)
        let slug = `${baseSlug}-tour`

        let counter = 0;
        const selfId = this.getQuery()._id;
        while (await Tour.exists({ slug, _id: { $ne: selfId } })) {
            slug = `${baseSlug}-tour-${counter++}`
        }

        update.slug = slug
    }

    this.setUpdate(update)

    next()
});

export const Tour = model<ITour>("Tour", tourSchema);
