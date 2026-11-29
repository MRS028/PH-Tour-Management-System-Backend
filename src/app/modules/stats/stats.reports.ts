import { Booking } from "../booking/booking.model";
import { BOOKING_STATUS } from "../booking/booking.interface";
import { PAYMENT_STATUS } from "../payment/payment.interface";

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LIVE = [BOOKING_STATUS.PENDING, BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.COMPLETED];

/**
 * Business report for the last `months` months (by booking date). Revenue = paid payments only.
 * Everything is one aggregation over bookings joined with their payment, tour, division and type.
 */
export const getReport = async (months = 12) => {
  const from = new Date();
  from.setMonth(from.getMonth() - (months - 1), 1);
  from.setHours(0, 0, 0, 0);

  const [r] = await Booking.aggregate([
    { $match: { createdAt: { $gte: from } } },
    { $lookup: { from: "payments", localField: "payment", foreignField: "_id", as: "p" } },
    { $set: { p: { $first: "$p" } } },
    { $set: { paid: { $eq: ["$p.status", PAYMENT_STATUS.PAID] }, live: { $in: ["$status", LIVE] } } },
    { $set: { revenue: { $cond: ["$paid", "$p.amount", 0] } } },
    { $lookup: { from: "tours", localField: "tour", foreignField: "_id", as: "t" } },
    { $set: { t: { $first: "$t" } } },
    {
      $facet: {
        summary: [
          {
            $group: {
              _id: null,
              bookings: { $sum: 1 },
              paidBookings: { $sum: { $cond: ["$paid", 1, 0] } },
              cancelled: { $sum: { $cond: [{ $in: ["$status", [BOOKING_STATUS.CANCELLED, BOOKING_STATUS.FAILED]] }, 1, 0] } },
              revenue: { $sum: "$revenue" },
              travelers: { $sum: { $cond: ["$live", "$guestCount", 0] } },
              discounts: { $sum: { $cond: ["$paid", { $ifNull: ["$p.discount", 0] }, 0] } },
              customers: { $addToSet: "$user" },
            },
          },
        ],
        repeat: [
          { $match: { live: true } },
          { $group: { _id: "$user", n: { $sum: 1 } } },
          { $group: { _id: null, customers: { $sum: 1 }, repeat: { $sum: { $cond: [{ $gt: ["$n", 1] }, 1, 0] } } } },
        ],
        monthly: [
          {
            $group: {
              _id: { y: { $year: "$createdAt" }, m: { $month: "$createdAt" } },
              bookings: { $sum: 1 },
              revenue: { $sum: "$revenue" },
              cancelled: { $sum: { $cond: [{ $in: ["$status", [BOOKING_STATUS.CANCELLED, BOOKING_STATUS.FAILED]] }, 1, 0] } },
            },
          },
        ],
        byDivision: [
          { $match: { paid: true } },
          { $lookup: { from: "divisions", localField: "t.division", foreignField: "_id", as: "d" } },
          { $group: { _id: { $ifNull: [{ $first: "$d.name" }, "Unknown"] }, revenue: { $sum: "$revenue" }, bookings: { $sum: 1 } } },
          { $sort: { revenue: -1 } },
        ],
        byType: [
          { $match: { paid: true } },
          { $lookup: { from: "tourtypes", localField: "t.tourType", foreignField: "_id", as: "ty" } },
          { $group: { _id: { $ifNull: [{ $first: "$ty.name" }, "Other"] }, revenue: { $sum: "$revenue" }, bookings: { $sum: 1 } } },
          { $sort: { revenue: -1 } },
        ],
        topTours: [
          { $match: { live: true } },
          { $group: { _id: "$tour", title: { $first: "$t.title" }, slug: { $first: "$t.slug" }, bookings: { $sum: 1 }, travelers: { $sum: "$guestCount" }, revenue: { $sum: "$revenue" } } },
          { $sort: { revenue: -1 } },
          { $limit: 8 },
        ],
        methods: [
          { $match: { paid: true } },
          { $group: { _id: { $ifNull: [{ $arrayElemAt: [{ $split: [{ $ifNull: ["$p.paymentGatewayData.card_type", "Other"] }, "-"] }, 0] }, "Other"] }, payments: { $sum: 1 }, amount: { $sum: "$revenue" } } },
          { $sort: { amount: -1 } },
        ],
        coupons: [
          { $match: { paid: true, "p.couponCode": { $exists: true, $ne: null } } },
          { $group: { _id: "$p.couponCode", uses: { $sum: 1 }, discount: { $sum: { $ifNull: ["$p.discount", 0] } }, revenue: { $sum: "$revenue" } } },
          { $sort: { uses: -1 } },
        ],
      },
    },
  ]);

  const s = r.summary[0] ?? { bookings: 0, paidBookings: 0, cancelled: 0, revenue: 0, travelers: 0, discounts: 0, customers: [] };
  const rep = r.repeat[0] ?? { customers: 0, repeat: 0 };

  // every month in the range, including empty ones
  const monthly = Array.from({ length: months }, (_, i) => {
    const d = new Date(from);
    d.setMonth(from.getMonth() + i);
    const row = r.monthly.find((x: { _id: { y: number; m: number } }) => x._id.y === d.getFullYear() && x._id.m === d.getMonth() + 1);
    return { month: MONTH[d.getMonth()], year: d.getFullYear(), bookings: row?.bookings ?? 0, revenue: row?.revenue ?? 0, cancelled: row?.cancelled ?? 0 };
  });

  return {
    range: { months, from },
    summary: {
      revenue: s.revenue,
      bookings: s.bookings,
      paidBookings: s.paidBookings,
      averageBooking: s.paidBookings ? Math.round(s.revenue / s.paidBookings) : 0,
      cancellationRate: s.bookings ? Math.round((s.cancelled / s.bookings) * 1000) / 10 : 0,
      travelers: s.travelers,
      customers: s.customers.length,
      repeatRate: rep.customers ? Math.round((rep.repeat / rep.customers) * 1000) / 10 : 0,
      discounts: s.discounts,
    },
    monthly,
    byDivision: r.byDivision.map((x: { _id: string; revenue: number; bookings: number }) => ({ name: x._id, revenue: x.revenue, bookings: x.bookings })),
    byType: r.byType.map((x: { _id: string; revenue: number; bookings: number }) => ({ name: x._id, revenue: x.revenue, bookings: x.bookings })),
    topTours: r.topTours.map((x: { _id: unknown; title?: string; slug?: string; bookings: number; travelers: number; revenue: number }) => ({ ...x, _id: String(x._id) })),
    paymentMethods: r.methods.map((x: { _id: string; payments: number; amount: number }) => ({ method: x._id, payments: x.payments, amount: x.amount })),
    coupons: r.coupons.map((x: { _id: string; uses: number; discount: number; revenue: number }) => ({ code: x._id, uses: x.uses, discount: x.discount, revenue: x.revenue })),
  };
};
