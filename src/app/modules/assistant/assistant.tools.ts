import { Types } from "mongoose";
import { Booking } from "../booking/booking.model";
import { BOOKING_STATUS } from "../booking/booking.interface";
import { Division } from "../division/division.model";
import { Tour } from "../tour/tour.model";

/** OpenAI-style function definitions (OpenRouter uses this format). All tools are read-only. */
export const TOOL_DEFINITIONS = [
  {
    type: "function",
    function: {
      name: "search_tours",
      description:
        "Search TourPro's tours. Use for any question about which tours exist, prices, dates or destinations. Returns up to `limit` upcoming tours with price per person, dates, seats left and rating.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Words to match in the title, location or description, e.g. 'beach', 'Sajek', 'tea garden'." },
          destination: { type: "string", description: "Division name, e.g. 'Chattogram', 'Sylhet', 'Khulna'." },
          max_price: { type: "number", description: "Maximum price per person in BDT." },
          min_price: { type: "number", description: "Minimum price per person in BDT." },
          month: { type: "string", description: "Only tours starting in this month, format YYYY-MM." },
          include_past: { type: "boolean", description: "Also include tours that already started. Default false." },
          limit: { type: "number", description: "How many tours to return (1–8). Default 5." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_tour_details",
      description: "Full details for one tour: itinerary, what's included/excluded, departure point, minimum age, group size, seats left, guides and rating.",
      parameters: {
        type: "object",
        properties: { slug: { type: "string", description: "The tour slug returned by search_tours." } },
        required: ["slug"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_destinations",
      description: "All destinations (divisions of Bangladesh) TourPro runs tours in, with how many tours each has and the starting price.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "get_my_bookings",
      description: "The signed-in traveler's own bookings with status, payment and refund info. Only works if the traveler is signed in.",
      parameters: { type: "object", properties: {} },
    },
  },
] as const;

export interface ToolContext {
  userId?: string;
}

/** A tour card the chat UI can show under the reply. */
export interface TourCard {
  slug: string;
  title: string;
  thumbnail?: string;
  location?: string;
  costFrom?: number;
  startDate?: Date;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const days = (start?: Date, end?: Date) =>
  start && end ? Math.max(1, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 86400000) + 1) : undefined;

const seatsTakenFor = async (tourIds: Types.ObjectId[]) => {
  const rows = await Booking.aggregate<{ _id: Types.ObjectId; seats: number }>([
    { $match: { tour: { $in: tourIds }, status: { $in: [BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED] } } },
    { $group: { _id: "$tour", seats: { $sum: "$guestCount" } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.seats]));
};

const searchTours = async (args: Record<string, unknown>, cards: Map<string, TourCard>) => {
  const filter: Record<string, unknown> = {};
  const and: Record<string, unknown>[] = [];

  const query = String(args.query ?? "").trim().slice(0, 60);
  if (query) {
    // any of the words may match
    const words = query.split(/\s+/).filter((w) => w.length > 1).slice(0, 5);
    const ors = words.flatMap((w) => ["title", "location", "description"].map((f) => ({ [f]: { $regex: escapeRegex(w), $options: "i" } })));
    if (ors.length) and.push({ $or: ors });
  }
  const destination = String(args.destination ?? "").trim();
  if (destination) {
    const divisions = await Division.find({ name: { $regex: escapeRegex(destination.slice(0, 40)), $options: "i" } }).select("_id");
    and.push({ division: { $in: divisions.map((d) => d._id) } });
  }
  const price: Record<string, number> = {};
  if (Number(args.min_price) > 0) price.$gte = Number(args.min_price);
  if (Number(args.max_price) > 0) price.$lte = Number(args.max_price);
  if (Object.keys(price).length) filter.costFrom = price;

  const month = String(args.month ?? "");
  if (/^\d{4}-\d{2}$/.test(month)) {
    const from = new Date(`${month}-01T00:00:00Z`);
    const to = new Date(from);
    to.setUTCMonth(to.getUTCMonth() + 1);
    and.push({ startDate: { $gte: from, $lt: to } });
  } else if (!args.include_past) {
    and.push({ startDate: { $gte: new Date() } });
  }
  if (and.length) filter.$and = and;

  const limit = Math.min(8, Math.max(1, Number(args.limit) || 5));
  const tours = await Tour.find(filter)
    .sort("startDate")
    .limit(limit)
    .populate("division", "name")
    .populate("tourType", "name")
    .select("title slug thumbnail images location costFrom startDate endDate maxGuest ratingAvg ratingCount division tourType")
    .lean();
  const taken = await seatsTakenFor(tours.map((t) => t._id));

  return {
    count: tours.length,
    tours: tours.map((t) => {
      cards.set(t.slug ?? "", { slug: t.slug ?? "", title: t.title, thumbnail: t.thumbnail ?? t.images?.[0], location: t.location, costFrom: t.costFrom, startDate: t.startDate });
      return {
        title: t.title,
        slug: t.slug,
        url: `/tours/${t.slug}`,
        destination: (t.division as unknown as { name?: string })?.name,
        type: (t.tourType as unknown as { name?: string })?.name,
        location: t.location,
        price_per_person_bdt: t.costFrom,
        start_date: t.startDate?.toISOString().slice(0, 10),
        end_date: t.endDate?.toISOString().slice(0, 10),
        days: days(t.startDate, t.endDate),
        seats_left: t.maxGuest ? Math.max(0, t.maxGuest - (taken.get(String(t._id)) ?? 0)) : "no limit",
        rating: t.ratingCount ? `${t.ratingAvg}/5 from ${t.ratingCount} reviews` : "no reviews yet",
      };
    }),
  };
};

const getTourDetails = async (args: Record<string, unknown>, cards: Map<string, TourCard>) => {
  const slug = String(args.slug ?? "").trim();
  const t = await Tour.findOne({ slug })
    .populate("division", "name")
    .populate("tourType", "name")
    .populate("guides", "name")
    .lean();
  if (!t) return { error: `No tour with slug "${slug}". Use search_tours to find the right slug.` };
  const taken = await seatsTakenFor([t._id]);
  cards.set(t.slug ?? "", { slug: t.slug ?? "", title: t.title, thumbnail: t.thumbnail ?? t.images?.[0], location: t.location, costFrom: t.costFrom, startDate: t.startDate });

  return {
    title: t.title,
    url: `/tours/${t.slug}`,
    destination: (t.division as unknown as { name?: string })?.name,
    type: (t.tourType as unknown as { name?: string })?.name,
    location: t.location,
    description: t.description?.slice(0, 800),
    price_per_person_bdt: t.costFrom,
    start_date: t.startDate?.toISOString().slice(0, 10),
    end_date: t.endDate?.toISOString().slice(0, 10),
    days: days(t.startDate, t.endDate),
    departure_from: t.departureLocation,
    destination_point: t.arrivalLocation,
    group_size: t.maxGuest ?? "flexible",
    seats_left: t.maxGuest ? Math.max(0, t.maxGuest - (taken.get(String(t._id)) ?? 0)) : "no limit",
    minimum_age: t.minAge ?? "all ages",
    itinerary: t.tourPlan?.slice(0, 10),
    included: t.included,
    not_included: t.excluded,
    amenities: t.amenities,
    guides: (t.guides as unknown as { name: string }[] | undefined)?.map((g) => g.name),
    rating: t.ratingCount ? `${t.ratingAvg}/5 from ${t.ratingCount} reviews` : "no reviews yet",
  };
};

const listDestinations = async () => {
  const rows = await Division.aggregate<{ name: string; tours: number; from?: number }>([
    { $lookup: { from: "tours", localField: "_id", foreignField: "division", as: "t" } },
    { $project: { _id: 0, name: 1, tours: { $size: "$t" }, from: { $min: "$t.costFrom" } } },
    { $sort: { name: 1 } },
  ]);
  return { destinations: rows.map((r) => ({ name: r.name, tours: r.tours, price_from_bdt: r.from ?? null })) };
};

const getMyBookings = async (ctx: ToolContext) => {
  if (!ctx.userId) return { error: "The traveler is not signed in. Ask them to sign in to see their bookings." };
  const bookings = await Booking.find({ user: ctx.userId })
    .sort("-createdAt")
    .limit(10)
    .populate("tour", "title slug startDate")
    .populate("payment", "status amount refund.status refund.amount")
    .lean();
  return {
    bookings: bookings.map((b) => {
      const tour = b.tour as unknown as { title?: string; slug?: string; startDate?: Date } | null;
      const payment = b.payment as unknown as { status?: string; amount?: number; refund?: { status?: string; amount?: number } } | null;
      return {
        reference: `BK-${String(b._id).slice(-6).toUpperCase()}`,
        tour: tour?.title ?? "Tour no longer available",
        url: tour?.slug ? `/tours/${tour.slug}` : undefined,
        departure: tour?.startDate?.toISOString().slice(0, 10),
        travelers: b.guestCount,
        booking_status: b.status,
        payment_status: payment?.status,
        amount_bdt: payment?.amount,
        refund: payment?.refund?.status ? `${payment.refund.status} (${payment.refund.amount} BDT)` : undefined,
      };
    }),
    manage_url: "/account/bookings",
  };
};

/** Runs one tool call. Never throws — errors go back to the model as data. */
export const runTool = async (name: string, rawArgs: string, ctx: ToolContext, cards: Map<string, TourCard>) => {
  let args: Record<string, unknown> = {};
  try {
    args = rawArgs ? JSON.parse(rawArgs) : {};
    if (typeof args !== "object" || args === null || Array.isArray(args)) args = {};
  } catch {
    return { error: "Arguments were not valid JSON." };
  }
  try {
    switch (name) {
      case "search_tours":
        return await searchTours(args, cards);
      case "get_tour_details":
        return await getTourDetails(args, cards);
      case "list_destinations":
        return await listDestinations();
      case "get_my_bookings":
        return await getMyBookings(ctx);
      default:
        return { error: `Unknown tool ${name}` };
    }
  } catch (e) {
    return { error: `Tool failed: ${(e as Error).message}` };
  }
};
