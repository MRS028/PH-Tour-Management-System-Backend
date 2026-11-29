import { Booking } from "../booking/booking.model";
import { BOOKING_STATUS } from "../booking/booking.interface";
import { Division } from "../division/division.model";
import { Payment } from "../payment/payment.model";
import { PAYMENT_STATUS } from "../payment/payment.interface";
import { Tour, TourType } from "../tour/tour.model";
import { User } from "../user/user.model";

const startOfMonth = (offset = 0) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() + offset, 1);
};

const growth = (current: number, previous: number) =>
  previous === 0 ? (current > 0 ? 100 : 0) : Math.round(((current - previous) / previous) * 1000) / 10;

/** Everything the admin overview needs, in one request. */
const getOverview = async () => {
  const thisMonth = startOfMonth(0);
  const lastMonth = startOfMonth(-1);
  const yearAgo = startOfMonth(-11);

  const [
    totalUsers,
    verifiedUsers,
    newUsersThisMonth,
    newUsersLastMonth,
    usersByRole,
    totalTours,
    upcomingTours,
    totalDivisions,
    totalTourTypes,
    bookingsByStatus,
    bookingsThisMonth,
    bookingsLastMonth,
    revenueTotals,
    monthly,
    topTours,
    recentBookings,
  ] = await Promise.all([
    User.countDocuments({ isDeleted: { $ne: true } }),
    User.countDocuments({ isDeleted: { $ne: true }, isVerified: true }),
    User.countDocuments({ createdAt: { $gte: thisMonth } }),
    User.countDocuments({ createdAt: { $gte: lastMonth, $lt: thisMonth } }),
    User.aggregate<{ _id: string; count: number }>([{ $group: { _id: "$role", count: { $sum: 1 } } }]),
    Tour.countDocuments(),
    Tour.countDocuments({ startDate: { $gte: new Date() } }),
    Division.countDocuments(),
    TourType.countDocuments(),
    Booking.aggregate<{ _id: string; count: number }>([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    Booking.countDocuments({ createdAt: { $gte: thisMonth } }),
    Booking.countDocuments({ createdAt: { $gte: lastMonth, $lt: thisMonth } }),
    Payment.aggregate<{ _id: null; total: number; thisMonth: number; lastMonth: number }>([
      { $match: { status: PAYMENT_STATUS.PAID } },
      {
        $group: {
          _id: null,
          total: { $sum: "$amount" },
          thisMonth: { $sum: { $cond: [{ $gte: ["$updatedAt", thisMonth] }, "$amount", 0] } },
          lastMonth: {
            $sum: { $cond: [{ $and: [{ $gte: ["$updatedAt", lastMonth] }, { $lt: ["$updatedAt", thisMonth] }] }, "$amount", 0] },
          },
        },
      },
    ]),
    // last 12 months: bookings created + revenue collected
    Booking.aggregate<{ _id: { y: number; m: number }; bookings: number; revenue: number }>([
      { $match: { createdAt: { $gte: yearAgo } } },
      { $lookup: { from: "payments", localField: "payment", foreignField: "_id", as: "payment" } },
      { $unwind: { path: "$payment", preserveNullAndEmptyArrays: true } },
      {
        $group: {
          _id: { y: { $year: "$createdAt" }, m: { $month: "$createdAt" } },
          bookings: { $sum: 1 },
          revenue: { $sum: { $cond: [{ $eq: ["$payment.status", PAYMENT_STATUS.PAID] }, "$payment.amount", 0] } },
        },
      },
    ]),
    Booking.aggregate<{ _id: unknown; bookings: number; guests: number; title: string; slug: string; thumbnail: string; revenue: number }>([
      { $match: { status: { $in: [BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.COMPLETED, BOOKING_STATUS.PENDING] } } },
      { $lookup: { from: "payments", localField: "payment", foreignField: "_id", as: "payment" } },
      { $unwind: { path: "$payment", preserveNullAndEmptyArrays: true } },
      {
        $group: {
          _id: "$tour",
          bookings: { $sum: 1 },
          guests: { $sum: "$guestCount" },
          revenue: { $sum: { $cond: [{ $eq: ["$payment.status", PAYMENT_STATUS.PAID] }, "$payment.amount", 0] } },
        },
      },
      { $sort: { bookings: -1, revenue: -1 } },
      { $limit: 5 },
      { $lookup: { from: "tours", localField: "_id", foreignField: "_id", as: "tour" } },
      { $unwind: "$tour" },
      { $project: { bookings: 1, guests: 1, revenue: 1, title: "$tour.title", slug: "$tour.slug", thumbnail: "$tour.thumbnail" } },
    ]),
    Booking.find()
      .sort("-createdAt")
      .limit(6)
      .populate("user", "name email picture")
      .populate("tour", "title slug")
      .populate("payment", "status amount"),
  ]);

  const statusCount = (s: string) => bookingsByStatus.find((b) => b._id === s)?.count ?? 0;
  const revenue = revenueTotals[0] ?? { total: 0, thisMonth: 0, lastMonth: 0 };

  // fill all 12 months (including empty ones) in order
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = startOfMonth(i - 11);
    const row = monthly.find((m) => m._id.y === d.getFullYear() && m._id.m === d.getMonth() + 1);
    return {
      month: d.toLocaleString("en-US", { month: "short" }),
      year: d.getFullYear(),
      bookings: row?.bookings ?? 0,
      revenue: row?.revenue ?? 0,
    };
  });

  return {
    users: {
      total: totalUsers,
      verified: verifiedUsers,
      newThisMonth: newUsersThisMonth,
      growth: growth(newUsersThisMonth, newUsersLastMonth),
      byRole: Object.fromEntries(usersByRole.map((r) => [r._id, r.count])),
    },
    tours: { total: totalTours, upcoming: upcomingTours, divisions: totalDivisions, tourTypes: totalTourTypes },
    bookings: {
      total: bookingsByStatus.reduce((s, b) => s + b.count, 0),
      thisMonth: bookingsThisMonth,
      growth: growth(bookingsThisMonth, bookingsLastMonth),
      byStatus: Object.fromEntries(Object.values(BOOKING_STATUS).map((s) => [s, statusCount(s)])),
    },
    revenue: {
      total: revenue.total,
      thisMonth: revenue.thisMonth,
      growth: growth(revenue.thisMonth, revenue.lastMonth),
    },
    monthly: months,
    topTours,
    recentBookings,
  };
};

export const StatsService = { getOverview };
