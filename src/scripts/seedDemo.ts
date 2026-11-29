/* eslint-disable no-console */
/**
 * Demo data so the site and dashboard look lived-in: travelers, guides, a year of bookings and
 * payments, reviews (some with replies), contact messages and admin notifications.
 *
 *   npm run seed:demo              add demo data (skipped if it's already there)
 *   npm run seed:demo -- --reset   remove the old demo data, then add it again
 *   npm run seed:demo -- --remove  remove all demo data
 *
 * Needs the tours from `npm run seed:tours` first.
 * Every demo user has an @demo.tourpro.app email, and every other demo document carries
 * `demo: true`, so removal never touches real data. Nothing here sends email.
 * All demo accounts use the password Demo@1234.
 */
import bcryptjs from "bcryptjs";
import mongoose, { Types } from "mongoose";
import { envVars } from "../app/config/env";
import { Booking } from "../app/modules/booking/booking.model";
import { Hotel, Vehicle } from "../app/modules/operations/operations.model";
import { Coupon } from "../app/modules/coupon/coupon.model";
import "../app/modules/division/division.model"; // registers the model used in populate
import { Inquiry } from "../app/modules/inquiry/inquiry.model";
import { Notification } from "../app/modules/notification/notification.model";
import { Payment } from "../app/modules/payment/payment.model";
import { Review } from "../app/modules/review/review.model";
import { Tour } from "../app/modules/tour/tour.model";
import { User } from "../app/modules/user/user.model";

const DOMAIN = "demo.tourpro.app";
const PASSWORD = "Demo@1234";
const DAY = 86400000;
const now = Date.now();

/* ------------------------ deterministic randomness ------------------------ */
let state = 20261129;
const rand = () => {
  state = (state * 1664525 + 1013904223) % 4294967296;
  return state / 4294967296;
};
const pick = <T>(list: T[]) => list[Math.floor(rand() * list.length)];
const between = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
const weighted = <T>(items: [T, number][]) => {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let r = rand() * total;
  for (const [item, w] of items) if ((r -= w) <= 0) return item;
  return items[items.length - 1][0];
};
/** more recent dates are likelier, so the charts show growth */
const recentDaysAgo = (maxDays: number) => Math.floor(maxDays * Math.pow(rand(), 1.6));

/* --------------------------------- people --------------------------------- */
const travelers: [string, "men" | "women", string][] = [
  ["Tanvir Ahmed", "men", "Dhanmondi, Dhaka"],
  ["Farhana Rahman", "women", "Uttara, Dhaka"],
  ["Sakib Hasan", "men", "Mirpur, Dhaka"],
  ["Nadia Islam", "women", "Agrabad, Chattogram"],
  ["Rafiq Chowdhury", "men", "Zindabazar, Sylhet"],
  ["Sharmin Akter", "women", "Banani, Dhaka"],
  ["Imran Kabir", "men", "Mohammadpur, Dhaka"],
  ["Tasnia Haque", "women", "Khulshi, Chattogram"],
  ["Arman Hossain", "men", "Boalia, Rajshahi"],
  ["Mehjabin Sultana", "women", "Bashundhara, Dhaka"],
  ["Rakib Uddin", "men", "Sonadanga, Khulna"],
  ["Sadia Parvin", "women", "Gulshan, Dhaka"],
  ["Fahim Morshed", "men", "Nasirabad, Chattogram"],
  ["Anika Tabassum", "women", "Lalmatia, Dhaka"],
  ["Shahriar Kabir", "men", "Badda, Dhaka"],
  ["Ishrat Jahan", "women", "Ambarkhana, Sylhet"],
  ["Mahmudul Hasan", "men", "Savar, Dhaka"],
  ["Rumana Ferdous", "women", "Mohakhali, Dhaka"],
  ["Nayeem Islam", "men", "Narayanganj"],
  ["Lamia Chowdhury", "women", "Halishahar, Chattogram"],
  ["Ashik Rahman", "men", "Rampura, Dhaka"],
  ["Tahmina Begum", "women", "Barishal Sadar"],
  ["Zubair Alam", "men", "Cumilla"],
  ["Nusaiba Karim", "women", "Wari, Dhaka"],
];

const guides: { name: string; g: "men" | "women"; address: string; divisions: string[] }[] = [
  { name: "Arif Hossain", g: "men", address: "Bandarban", divisions: ["Chattogram"] },
  { name: "Mitu Das", g: "women", address: "Srimangal, Moulvibazar", divisions: ["Sylhet"] },
  { name: "Kamal Sarder", g: "men", address: "Mongla, Bagerhat", divisions: ["Khulna", "Barishal"] },
  { name: "Rehana Parvin", g: "women", address: "Puran Dhaka", divisions: ["Dhaka", "Rajshahi"] },
];

const emailOf = (name: string) => `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@${DOMAIN}`;
const phone = () => `01${pick(["3", "5", "6", "7", "8", "9"])}${String(between(10000000, 99999999))}`;
const portrait = (g: "men" | "women", i: number) => `https://randomuser.me/api/portraits/${g}/${(i * 7 + 11) % 90}.jpg`;

/* --------------------------------- reviews -------------------------------- */
const comments: Record<number, string[]> = {
  5: [
    "Everything was organised to the minute. The guide knew every boatman and tea stall on the way, and the hotel was better than the photos.",
    "Best trip we've taken as a family. The kids still talk about it. Pickup was on time and the food on the way was great.",
    "Our guide made the whole trip. Patient, funny, and he found us a quiet spot for sunset away from the crowds.",
    "Worth every taka. No hidden costs, the bus was comfortable and the itinerary left enough free time.",
    "অসাধারণ অভিজ্ঞতা! গাইড খুব আন্তরিক ছিলেন আর থাকার ব্যবস্থাও ভালো ছিল। আবার যাবো।",
    "Booked for my parents and they loved it. The team called me twice to say they had arrived safely.",
  ],
  4: [
    "Lovely trip and a great guide. The bus left Dhaka about an hour late, otherwise everything went to plan.",
    "Beautiful places and good food. Would have liked one more free afternoon, but I'd book again.",
    "Well run and good value. Rooms were simple but clean. The day trips were the highlight.",
    "খুব ভালো ট্যুর ছিল। শুধু ফেরার দিন একটু তাড়াহুড়ো হয়েছে।",
  ],
  3: [
    "The places were amazing but the group was large and some stops felt rushed. The guide was helpful though.",
    "Good trip overall, but the hotel on the first night was not what was described. They moved us the next day.",
  ],
  2: ["Weather ruined half the plan and the backup activities were thin. Staff were apologetic and helpful."],
};
const replies = [
  "Thank you for travelling with us! We've shared your note with the guide — it made his week.",
  "Thanks for the honest feedback. We've changed the departure time so the bus leaves on schedule.",
  "We're sorry about the hotel. We've removed it from this trip and booked a better one for the next departures.",
  "ধন্যবাদ! আপনার পরিবারকে আবার আমাদের সাথে পেতে চাই।",
];

/* ---------------------------------- remove --------------------------------- */
const removeDemo = async () => {
  const demoUsers = await User.find({ email: { $regex: `@${DOMAIN.replace(/\./g, "\\.")}$` } }).select("_id");
  const ids = demoUsers.map((u) => u._id);
  const res = {
    reviews: (await Review.collection.deleteMany({ $or: [{ demo: true }, { user: { $in: ids } }] })).deletedCount,
    payments: (await Payment.collection.deleteMany({ demo: true })).deletedCount,
    bookings: (await Booking.collection.deleteMany({ $or: [{ demo: true }, { user: { $in: ids } }] })).deletedCount,
    inquiries: (await Inquiry.collection.deleteMany({ demo: true })).deletedCount,
    notifications: (await Notification.collection.deleteMany({ $or: [{ demo: true }, { recipient: { $in: ids } }] })).deletedCount,
    guidesUnassigned: (await Tour.updateMany({ guides: { $in: ids } }, { $pull: { guides: { $in: ids } } })).modifiedCount,
    users: (await User.deleteMany({ _id: { $in: ids } })).deletedCount,
    vehicles: (await Vehicle.collection.deleteMany({ demo: true })).deletedCount,
    hotels: (await Hotel.collection.deleteMany({ demo: true })).deletedCount,
    coupons: (await Coupon.collection.deleteMany({ demo: true })).deletedCount,
  };
  await syncRatings();
  console.log("Removed demo data:", res);
};

const syncRatings = async () => {
  const tours = await Tour.find().select("_id");
  for (const t of tours) {
    const [agg] = await Review.aggregate<{ avg: number; count: number }>([
      { $match: { tour: t._id, status: "published" } },
      { $group: { _id: null, avg: { $avg: "$rating" }, count: { $sum: 1 } } },
    ]);
    await Tour.updateOne({ _id: t._id }, { ratingAvg: agg ? Math.round(agg.avg * 10) / 10 : 0, ratingCount: agg?.count ?? 0 });
  }
};

/* ----------------------------------- add ----------------------------------- */
const addDemo = async () => {
  const tours = await Tour.find().populate<{ division: { name: string } }>("division", "name").lean();
  if (!tours.length) throw new Error("No tours found. Run `npm run seed:tours` first.");
  if (await User.exists({ email: { $regex: `@${DOMAIN.replace(/\./g, "\\.")}$` } })) {
    console.log("Demo data is already there. Use --reset to rebuild it or --remove to delete it.");
    return;
  }

  const hash = await bcryptjs.hash(PASSWORD, Number(envVars.BCRYPT_SALT_ROUNDS) || 10);
  const credentials = (email: string) => [{ provider: "credentials", providerId: email }];

  // travelers, joined over the past year
  const userDocs = travelers.map(([name, g, address], i) => {
    const email = emailOf(name);
    const joined = new Date(now - (recentDaysAgo(360) + 20) * DAY);
    return {
      _id: new Types.ObjectId(),
      name,
      email,
      password: hash,
      role: "USER",
      phone: phone(),
      address,
      picture: i % 5 === 3 ? undefined : portrait(g, i),
      isVerified: true,
      isActive: i === 17 ? "BLOCKED" : "ACTIVE",
      isDeleted: false,
      auths: credentials(email),
      createdAt: joined,
      updatedAt: joined,
    };
  });
  const guideDocs = guides.map((gd, i) => {
    const email = emailOf(gd.name);
    const joined = new Date(now - (300 + i * 15) * DAY);
    return {
      _id: new Types.ObjectId(),
      name: gd.name,
      email,
      password: hash,
      role: "GUIDE",
      phone: phone(),
      address: gd.address,
      picture: portrait(gd.g, i + 40),
      isVerified: true,
      isActive: "ACTIVE",
      isDeleted: false,
      auths: credentials(email),
      createdAt: joined,
      updatedAt: joined,
    };
  });
  await User.collection.insertMany([...userDocs, ...guideDocs]);

  // guides lead the tours in their divisions
  for (const [i, gd] of guides.entries()) {
    const theirs = tours.filter((t) => gd.divisions.includes(t.division?.name));
    await Tour.updateMany({ _id: { $in: theirs.map((t) => t._id) } }, { $addToSet: { guides: guideDocs[i]._id } });
  }

  // a year of bookings + payments
  const held = new Map<string, number>(); // seats held by pending/confirmed
  const bookings: Record<string, unknown>[] = [];
  const payments: Record<string, unknown>[] = [];
  const completed: { booking: Types.ObjectId; user: Types.ObjectId; tour: Types.ObjectId; at: Date }[] = [];

  for (let n = 0; n < 72; n++) {
    const user = pick(userDocs.filter((u) => u.isActive === "ACTIVE"));
    const tour = pick(tours);
    const guests = weighted([[1, 3], [2, 5], [3, 2], [4, 2], [5, 1]]);
    const userAge = Math.floor((now - user.createdAt.getTime()) / DAY);
    const daysAgo = Math.min(recentDaysAgo(330), Math.max(0, userAge - 1));
    const at = new Date(now - daysAgo * DAY - between(0, 20) * 3600000);

    let status: string =
      daysAgo > 45
        ? weighted([["completed", 85], ["cancelled", 10], ["failed", 5]])
        : daysAgo > 7
          ? weighted([["confirmed", 80], ["cancelled", 12], ["failed", 8]])
          : weighted([["confirmed", 55], ["pending", 30], ["failed", 10], ["cancelled", 5]]);

    // never oversell a departure
    if (status === "confirmed" || status === "pending") {
      const taken = held.get(String(tour._id)) ?? 0;
      if (taken + guests > (tour.maxGuest ?? 99)) status = "cancelled";
      else held.set(String(tour._id), taken + guests);
    }

    const bookingId = new Types.ObjectId();
    const paymentId = new Types.ObjectId();
    const amount = (tour.costFrom ?? 0) * guests;
    const paymentStatus = { completed: "paid", confirmed: "paid", pending: "pending", cancelled: "cancelled", failed: "failed" }[status];
    const paidAt = new Date(at.getTime() + between(2, 40) * 60000);
    const method = weighted([["BKASH-BKash", 5], ["NAGAD-Nagad", 3], ["VISA-Dutch Bangla", 2], ["ROCKET-Rocket", 1]]);

    bookings.push({ _id: bookingId, user: user._id, tour: tour._id, payment: paymentId, guestCount: guests, status, createdAt: at, updatedAt: paidAt, demo: true });
    payments.push({
      _id: paymentId,
      booking: bookingId,
      transactionId: `TRXNDEMO${String(n + 1).padStart(4, "0")}${between(100, 999)}`,
      status: paymentStatus,
      amount,
      ...(paymentStatus === "paid" && {
        paymentGatewayData: { status: "VALID", card_type: method, bank_tran_id: `DEMO${paidAt.getTime()}${n}`, tran_date: paidAt.toISOString(), demo: true },
      }),
      createdAt: at,
      updatedAt: paymentStatus === "paid" ? paidAt : at,
      demo: true,
    });
    if (status === "completed") completed.push({ booking: bookingId, user: user._id, tour: tour._id, at });
  }
  await Booking.collection.insertMany(bookings);
  await Payment.collection.insertMany(payments);

  // reviews on most finished trips
  const reviewDocs = completed
    .filter(() => rand() < 0.7)
    .map((c, i) => {
      const rating = weighted([[5, 55], [4, 30], [3, 11], [2, 4]]);
      const at = new Date(Math.min(now - DAY, c.at.getTime() + between(8, 35) * DAY));
      const replied = rand() < 0.35;
      return {
        _id: new Types.ObjectId(),
        user: c.user,
        tour: c.tour,
        booking: c.booking,
        rating,
        comment: pick(comments[rating]),
        status: i === 3 ? "hidden" : "published",
        ...(replied && { reply: { message: pick(replies), repliedAt: new Date(Math.min(now, at.getTime() + between(1, 3) * DAY)) } }),
        createdAt: at,
        updatedAt: at,
        demo: true,
      };
    });
  if (reviewDocs.length) await Review.collection.insertMany(reviewDocs);
  await syncRatings();

  // fleet and partner hotels (fictional names), linked to the tours they serve
  const byTitle = (part: string) => tours.filter((t) => t.title.toLowerCase().includes(part.toLowerCase())).map((t) => t._id);
  const fleet: [string, string, string, number, string, string, string[], number?][] = [
    ["Green Line coach 1", "AC coach", "DHAKA METRO-BA 11-2041", 40, "Abdul Karim", "Dhaka (Arambagh)", ["Cox's Bazar", "Sajek", "Bandarban"]],
    ["Green Line coach 2", "AC coach", "DHAKA METRO-BA 11-2042", 40, "Mizanur Rahman", "Dhaka (Arambagh)", ["Sylhet Tea", "Tanguar", "Kuakata"]],
    ["Hiace microbus", "Microbus", "DHAKA METRO-CHA 15-7781", 12, "Selim Mia", "Dhaka (Banani)", ["Old Dhaka", "Paharpur", "Bisnakandi"]],
    ["Sajek chander gari A", "Jeep (chander gari)", "KHAGRA-THA 11-0193", 14, "Mong Sing Marma", "Khagrachari", ["Sajek"]],
    ["Bandarban chander gari", "Jeep (chander gari)", "BANDAR-THA 11-0457", 14, "Uching Marma", "Bandarban", ["Bandarban"], 6],
    ["MV Sundari launch cabin", "Launch cabin", "BIWTA-KH-2210", 30, "Captain Habib", "Mongla", ["Sundarbans", "Nijhum"]],
    ["Coral speedboat", "Speedboat", "BIWTA-CTG-0832", 10, "Jamal Uddin", "Teknaf", ["Saint Martin"]],
    ["Kaptai lake boat", "Speedboat", "BIWTA-RNG-0310", 12, "Tushar Chakma", "Rangamati", ["Rangamati"]],
    ["Corolla sedan", "Sedan", "DHAKA METRO-GA 27-4410", 4, "Rubel Hossain", "Dhaka (Gulshan)", []],
  ];
  await Vehicle.collection.insertMany(
    fleet.map(([name, type, plate, capacity, driverName, base, tourParts, serviceIn], i) => ({
      name,
      type,
      plate,
      capacity,
      driverName,
      driverPhone: phone(),
      base,
      status: i === 4 ? "maintenance" : i === 0 || i === 5 ? "on_trip" : "available",
      nextServiceAt: new Date(now + (serviceIn ?? between(10, 120)) * DAY),
      tours: tourParts.flatMap(byTitle),
      createdAt: new Date(now - between(100, 300) * DAY),
      updatedAt: new Date(now - between(0, 20) * DAY),
      demo: true,
    })),
  );
  const divisionId = (name: string) => tours.find((t) => t.division?.name === name)?.division as unknown as { _id: Types.ObjectId } | undefined;
  const stays: [string, string, string, number, number, number, string[], string[], number][] = [
    ["Laboni Sea View Inn", "Chattogram", "Kolatoli Road, Cox's Bazar", 4, 6500, 18, ["Sea view", "Pool", "Breakfast", "Wi-Fi"], ["Cox's Bazar"], 210],
    ["Sajek Cloud Cottage", "Chattogram", "Ruilui Para, Sajek", 3, 4200, 10, ["Hill view", "Breakfast", "Bonfire"], ["Sajek"], 45],
    ["Bandarban Hillside Retreat", "Chattogram", "Meghla, Bandarban", 3, 3800, 12, ["Hill view", "Restaurant", "Wi-Fi"], ["Bandarban"], 150],
    ["Rangamati Lakeside Lodge", "Chattogram", "Reserve Bazar, Rangamati", 3, 3500, 8, ["Lake view", "Boat jetty", "Breakfast"], ["Rangamati"], 95],
    ["Coral Bay Guest House", "Chattogram", "West Beach, Saint Martin's", 2, 3000, 10, ["Beach access", "Generator", "Seafood"], ["Saint Martin"], 30],
    ["Tea Leaf Resort", "Sylhet", "Radhanagar, Srimangal", 4, 7200, 14, ["Tea garden view", "Pool", "Breakfast", "Spa"], ["Sylhet Tea", "Bisnakandi"], 300],
    ["Mangrove Eco Lodge", "Khulna", "Mongla Port Road", 3, 3200, 12, ["River view", "Restaurant", "Guided walks"], ["Sundarbans"], 120],
    ["Sunrise Point Guest House", "Barishal", "Zero Point, Kuakata", 3, 3000, 12, ["Beach access", "Breakfast", "Bicycle rental"], ["Kuakata"], 75],
    ["Puthia Heritage Rest House", "Rajshahi", "Puthia, Rajshahi", 2, 2500, 8, ["Garden", "Breakfast"], ["Paharpur"], 180],
    ["Panam Riverside Inn", "Dhaka", "Sonargaon, Narayanganj", 3, 4500, 6, ["River view", "Restaurant", "Wi-Fi"], ["Old Dhaka"], 260],
  ];
  await Hotel.collection.insertMany(
    stays
      .filter(([, division]) => divisionId(division))
      .map(([name, division, location, stars, ratePerNight, roomsContracted, amenities, tourParts, contractDays], i) => ({
        name,
        division: divisionId(division)?._id,
        location,
        stars,
        ratePerNight,
        roomsContracted,
        contactName: pick(["Rashed", "Mousumi", "Habibur", "Shirin", "Kawsar", "Nasrin"]) + " (front desk)",
        contactPhone: phone(),
        amenities,
        status: i === 8 ? "paused" : "active",
        contractEndsAt: new Date(now + contractDays * DAY),
        tours: tourParts.flatMap(byTitle),
        createdAt: new Date(now - between(150, 360) * DAY),
        updatedAt: new Date(now - between(0, 30) * DAY),
        demo: true,
      })),
  );

  // promo codes, and a few past bookings that used one
  const chattogram = tours.find((t) => t.division?.name === "Chattogram")?.division as unknown as { _id: Types.ObjectId } | undefined;
  const coupons = [
    { code: "WINTER15", title: "Winter on the coast and in the hills", description: "15% off every Chattogram trip this winter: Cox's Bazar, Sajek, Bandarban, Rangamati and Saint Martin's.", type: "percent", value: 15, maxDiscount: 3000, minSpend: 8000, endsAt: new Date(now + 75 * DAY), divisions: chattogram ? [chattogram._id] : [], tours: [], isPublic: true },
    { code: "FIRSTTRIP", title: "Your first trip with us", description: "10% off your first booking, any tour.", type: "percent", value: 10, maxDiscount: 1500, perUserLimit: 1, tours: [], divisions: [], isPublic: true },
    { code: "HAOR1000", title: "Houseboat weekend", description: "৳1,000 off the Tanguar Haor houseboat trip for bookings of two or more.", type: "fixed", value: 1000, minSpend: 20000, usageLimit: 40, endsAt: new Date(now + 50 * DAY), tours: byTitle("Tanguar"), divisions: [], isPublic: true },
    { code: "STUDENT20", title: "Student clubs", description: "20% off for university clubs (private code, shared on request).", type: "percent", value: 20, maxDiscount: 2000, perUserLimit: 3, tours: [], divisions: [], isPublic: false },
    { code: "MONSOON10", title: "Monsoon specials", description: "10% off monsoon departures.", type: "percent", value: 10, maxDiscount: 1200, endsAt: new Date(now - 40 * DAY), tours: [], divisions: [], isPublic: true },
  ].map((c) => ({ perUserLimit: 1, active: true, ...c, createdAt: new Date(now - 120 * DAY), updatedAt: new Date(now - 10 * DAY), demo: true }));
  const insertedCoupons = await Coupon.collection.insertMany(coupons);
  const firstTrip = insertedCoupons.insertedIds[1];
  const used = bookings.filter((b) => b.status === "completed" || b.status === "confirmed").filter(() => rand() < 0.15);
  for (const b of used) {
    const p = payments.find((x) => (x.booking as Types.ObjectId).equals(b._id as Types.ObjectId));
    if (!p) continue;
    const original = Number(p.amount);
    const discount = Math.min(1500, Math.round(original * 0.1));
    await Booking.collection.updateOne({ _id: b._id as Types.ObjectId }, { $set: { coupon: firstTrip } });
    await Payment.collection.updateOne({ _id: p._id as Types.ObjectId }, { $set: { originalAmount: original, discount, couponCode: "FIRSTTRIP", amount: original - discount } });
  }

  // contact form messages
  const inquiryList: [string, string, string, string, number][] = [
    ["Plan a new trip", "We are six friends looking at Sajek or Bandarban in the second week of January. Which one is better for first-timers, and can you arrange a private jeep?", "new", "", 1],
    ["Group or corporate tour", "Our office (35 people) wants a two-day retreat near Dhaka in February. Do you run custom trips for groups this size? We'd need a conference room.", "new", "", 2],
    ["Existing booking", "I booked the Sundarbans trip for two. Can my mother join? She's 64 — is the launch comfortable for older travelers?", "replied", "Yes, she's very welcome. The launch has a lower-deck cabin with an attached bathroom, and we'll add her to your booking. We'll call you to confirm the details.", 5],
    ["Partnership", "We run a resort in Srimangal and would like to be listed as a stay option on your Sylhet tours. Who should we talk to?", "read", "", 8],
    ["Plan a new trip", "Is Saint Martin's open for tourists in March? I've heard there are new rules about overnight stays.", "replied", "Overnight stays are limited from February, so our March trips are day visits from Teknaf with nights in Cox's Bazar. We'll send you the updated plan.", 12],
    ["Something else", "Do you give student discounts? We are a university photography club.", "archived", "", 30],
  ];
  await Inquiry.collection.insertMany(
    inquiryList.map(([topic, message, status, reply, daysAgo], i) => {
      const at = new Date(now - daysAgo * DAY - i * 3600000);
      const name = travelers[(i * 5 + 2) % travelers.length][0];
      return {
        name,
        email: emailOf(name),
        topic,
        message,
        status,
        ...(reply && { reply: { message: reply, repliedAt: new Date(at.getTime() + 5 * 3600000) } }),
        createdAt: at,
        updatedAt: at,
        demo: true,
      };
    }),
  );

  // a recent activity feed for every admin
  const admins = await User.find({ role: { $in: ["ADMIN", "SUPER_ADMIN"] } }).select("_id");
  const recentBookings = bookings
    .map((b, i) => ({ b, p: payments[i] }))
    .sort((x, y) => (y.b.createdAt as Date).getTime() - (x.b.createdAt as Date).getTime())
    .slice(0, 8);
  const feed = [
    ...recentBookings.map(({ b, p }) => {
      const user = userDocs.find((u) => u._id.equals(b.user as Types.ObjectId));
      const tour = tours.find((t) => t._id.equals(b.tour as Types.ObjectId));
      const paid = p.status === "paid";
      return {
        type: paid ? "booking_paid" : "booking_created",
        title: paid ? "Payment received" : "New booking",
        message: `${user?.name} ${paid ? `paid ৳${Number(p.amount).toLocaleString("en-IN")} for` : "booked"} ${tour?.title}`,
        link: "/admin/bookings",
        at: b.createdAt as Date,
      };
    }),
    ...reviewDocs.slice(-3).map((r) => ({
      type: "review_created",
      title: `New ${r.rating}★ review`,
      message: `${userDocs.find((u) => u._id.equals(r.user))?.name} reviewed ${tours.find((t) => t._id.equals(r.tour))?.title}`,
      link: "/admin/reviews",
      at: r.createdAt,
    })),
    { type: "inquiry_created", title: "New message: Plan a new trip", message: `${travelers[2][0]} asked about Sajek or Bandarban in January`, link: "/admin/inbox", at: new Date(now - DAY) },
    { type: "user_registered", title: "New traveler", message: `${userDocs[userDocs.length - 1].name} created an account`, link: "/admin/customers", at: new Date(now - 2 * DAY) },
  ].filter((f) => now - f.at.getTime() < 80 * DAY);

  await Notification.collection.insertMany(
    admins.flatMap((a) =>
      feed.map((f, i) => ({
        recipient: a._id,
        type: f.type,
        title: f.title,
        message: f.message,
        link: f.link,
        read: i > 4,
        createdAt: f.at,
        updatedAt: f.at,
        demo: true,
      })),
    ),
  );

  const counts = bookings.reduce<Record<string, number>>((m, b) => ({ ...m, [b.status as string]: (m[b.status as string] ?? 0) + 1 }), {});
  console.log(`Added ${userDocs.length} travelers, ${guideDocs.length} guides, ${bookings.length} bookings`, counts);
  console.log(`      ${coupons.length} promo codes (${used.length} bookings used one), ${fleet.length} vehicles, ${stays.length} partner hotels, ${reviewDocs.length} reviews, ${inquiryList.length} contact messages, ${feed.length} notifications for each of ${admins.length} admin(s)`);
  console.log(`Demo accounts sign in with password ${PASSWORD}, e.g. ${userDocs[0].email} or ${guideDocs[0].email}`);
};

const run = async () => {
  await mongoose.connect(envVars.DB_URL);
  if (process.argv.includes("--remove")) await removeDemo();
  else {
    if (process.argv.includes("--reset")) await removeDemo();
    await addDemo();
  }
};

run()
  .catch((error) => {
    console.error("Demo seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
