/* eslint-disable no-console */
import { envVars } from "../../config/env";
import { emailLayout, type EmailRow } from "../../utils/emailLayout";
import { sendEmail, type EmailAttachment } from "../../utils/sendEmail";
import { getInvoiceData, renderInvoicePdf } from "../payment/invoice.service";
import { Booking } from "./booking.model";
import { Payment } from "../payment/payment.model";

export type BookingEmailEvent =
  | "created"
  | "paid"
  | "payment_failed"
  | "payment_cancelled"
  | "cancelled"
  | "confirmed"
  | "completed"
  | "refunded";

const money = (n: number) => `BDT ${Math.round(n).toLocaleString("en-IN")}`;
const day = (d?: Date) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "Flexible");
const ref = (id: string) => `BK-${id.slice(-6).toUpperCase()}`;

const COLORS = { primary: "#6366F1", success: "#059669", warning: "#D97706", danger: "#E11D48", neutral: "#64748B" };

/** Builds and sends the email for one booking event. Throws on failure (see queueBookingEmail). */
export const sendBookingEmail = async (bookingId: string, event: BookingEmailEvent) => {
  const booking = await Booking.findById(bookingId)
    .populate<{ user: { name: string; email: string } }>("user", "name email")
    .populate<{ tour: { title: string; slug: string; startDate?: Date; location?: string } }>("tour", "title slug startDate location")
    .populate<{ payment: { amount: number; transactionId: string } }>("payment", "amount transactionId");
  if (!booking?.user?.email) return;

  const first = booking.user.name.split(" ")[0];
  const amount = booking.payment?.amount ?? 0;
  const myBookings = `${envVars.FRONTEND_URL}/account/bookings`;
  const rows: EmailRow[] = [
    { label: "Booking", value: ref(String(booking._id)) },
    { label: "Tour", value: booking.tour?.title ?? "Tour" },
    { label: "Departure", value: day(booking.tour?.startDate) },
    { label: "Travelers", value: String(booking.guestCount) },
    { label: "Amount", value: money(amount) },
  ];

  let subject = "";
  let content: ReturnType<typeof emailLayout>;
  let attachments: EmailAttachment[] | undefined;

  switch (event) {
    case "refunded": {
      const refund = await Payment.findOne({ booking: booking._id }).select("refund");
      subject = `Refund started — ${booking.tour?.title}`;
      content = emailLayout({
        badge: { text: "Refund", color: COLORS.primary },
        title: "We've started your refund",
        intro: `Hi ${first}, we've sent a refund of ${money(refund?.refund?.amount ?? amount)} to SSLCommerz. It usually reaches your card or wallet within 7–10 working days, depending on your bank.`,
        rows: [...rows, { label: "Refund", value: money(refund?.refund?.amount ?? amount) }, { label: "Reason", value: refund?.refund?.remarks ?? "Booking cancelled" }],
        cta: { text: "View my bookings", url: myBookings },
        outro: "Questions about the refund? Just reply to this email.",
      });
      break;
    }

    case "created":
      subject = `Complete your booking — ${booking.tour?.title}`;
      content = emailLayout({
        badge: { text: "Awaiting payment", color: COLORS.warning },
        title: "Your seats are on hold",
        intro: `Hi ${first}, thanks for booking with TourPro! Complete the payment to confirm your trip.`,
        rows,
        cta: { text: "Pay now", url: myBookings },
        outro: "Unpaid bookings can be cancelled at any time from My bookings.",
      });
      break;

    case "paid": {
      const invoice = await getInvoiceData(String(booking._id));
      attachments = [{ filename: `${invoice.invoiceNo}.pdf`, content: await renderInvoicePdf(invoice), contentType: "application/pdf" }];
      subject = `Booking confirmed 🎉 ${booking.tour?.title}`;
      content = emailLayout({
        badge: { text: "Payment received", color: COLORS.success },
        title: "You're going! Your booking is confirmed",
        intro: `Hi ${first}, we've received your payment. Your invoice is attached to this email.`,
        rows: [...rows, { label: "Invoice", value: invoice.invoiceNo }, { label: "Transaction", value: invoice.transactionId }],
        cta: { text: "View my booking", url: myBookings },
        outro: "Please carry the invoice (printed or on your phone) on the day of departure. We'll send a reminder before you leave.",
      });
      break;
    }

    case "payment_failed":
    case "payment_cancelled":
      subject = event === "payment_failed" ? "Your payment didn't go through" : "Payment cancelled";
      content = emailLayout({
        badge: { text: event === "payment_failed" ? "Payment failed" : "Payment cancelled", color: COLORS.danger },
        title: event === "payment_failed" ? "We couldn't complete your payment" : "You cancelled the payment",
        intro: `Hi ${first}, no money was taken. Your booking is still saved — you can try again any time.`,
        rows,
        cta: { text: "Retry payment", url: myBookings },
      });
      break;

    case "cancelled":
      subject = `Booking cancelled — ${booking.tour?.title}`;
      content = emailLayout({
        badge: { text: "Cancelled", color: COLORS.neutral },
        title: "Your booking has been cancelled",
        intro: `Hi ${first}, booking ${ref(String(booking._id))} is now cancelled and the seats have been released.`,
        rows,
        cta: { text: "Find another tour", url: `${envVars.FRONTEND_URL}/tours` },
        outro: "If you paid for this booking, our team will contact you about the refund.",
      });
      break;

    case "confirmed":
      subject = `Booking confirmed — ${booking.tour?.title}`;
      content = emailLayout({
        badge: { text: "Confirmed", color: COLORS.success },
        title: "Your booking is confirmed",
        intro: `Hi ${first}, our team has confirmed your booking. See you soon!`,
        rows,
        cta: { text: "View my booking", url: myBookings },
      });
      break;

    case "completed":
      subject = `How was ${booking.tour?.title}?`;
      content = emailLayout({
        badge: { text: "Trip completed", color: COLORS.primary },
        title: "Welcome back! How was your trip?",
        intro: `Hi ${first}, we hope you loved ${booking.tour?.title}. A short review helps other travelers choose.`,
        rows: rows.slice(0, 3),
        cta: { text: "Write a review", url: `${envVars.FRONTEND_URL}/tours/${booking.tour?.slug}#reviews` },
      });
      break;
  }

  await sendEmail({ to: booking.user.email, subject, ...content, attachments });
};

/** Fire-and-forget: email problems must never break a booking or payment. */
export const queueBookingEmail = (bookingId: string, event: BookingEmailEvent) => {
  sendBookingEmail(bookingId, event).catch((error) => console.error(`Booking email (${event}) failed:`, (error as Error).message));
};
