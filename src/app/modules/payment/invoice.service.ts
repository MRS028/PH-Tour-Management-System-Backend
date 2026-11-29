import PDFDocument from "pdfkit";
import httpStatus from "http-status-codes";
import AppError from "../../errorHelpers/AppError";
import { Booking } from "../booking/booking.model";
import { PAYMENT_STATUS } from "./payment.interface";
import { getSettings } from "../settings/settings.service";

/** Data needed to draw an invoice (also reused for the email attachment). */
export interface InvoiceData {
  invoiceNo: string;
  issuedAt: Date;
  transactionId: string;
  customer: { name: string; email: string; phone?: string; address?: string };
  tour: { title: string; startDate?: Date; endDate?: Date; location?: string };
  unitPrice: number;
  guests: number;
  /** before the promo code */
  subtotal: number;
  discount: number;
  couponCode?: string;
  /** what was charged */
  amount: number;
  seller: { name: string; tagline?: string; legalName?: string; email: string; phone: string; address: string; vatRegistrationNo?: string; tradeLicenseNo?: string; note?: string };
}

const COLORS = { primary: "#006A4E", text: "#0F172A", muted: "#64748B", border: "#E2E8F0", soft: "#F1F5F9", success: "#059669" };

// Helvetica has no "৳" glyph, so money is written as "BDT 12,500"
const money = (n: number) => `BDT ${Math.round(n).toLocaleString("en-IN")}`;
const day = (d?: Date) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—");

export const invoiceNumber = (paymentId: string, date: Date, prefix = "INV") => {
  const ym = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}`;
  return `${prefix}-${ym}-${paymentId.slice(-6).toUpperCase()}`;
};

/** Draws a one-page A4 invoice and returns it as a PDF buffer. */
export const renderInvoicePdf = (data: InvoiceData): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 50, info: { Title: `Invoice ${data.invoiceNo}`, Author: data.seller.name } });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const left = 50;
    const right = doc.page.width - 50;
    const width = right - left;

    // header band
    doc.rect(0, 0, doc.page.width, 110).fill(COLORS.primary);
    doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(24).text(data.seller.name, left, 38, { width: 300 });
    doc.font("Helvetica").fontSize(10).text(data.seller.tagline ?? data.seller.address, left, 68, { width: 300 });
    doc.font("Helvetica-Bold").fontSize(20).text("INVOICE", left, 38, { width, align: "right" });
    doc.font("Helvetica").fontSize(10).text(data.invoiceNo, left, 66, { width, align: "right" });

    // paid stamp
    doc.roundedRect(right - 70, 125, 70, 24, 6).fill(COLORS.success);
    doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(11).text("PAID", right - 70, 132, { width: 70, align: "center" });

    // meta + bill to
    let y = 130;
    const label = (t: string, x: number, yy: number) => doc.fillColor(COLORS.muted).font("Helvetica").fontSize(9).text(t.toUpperCase(), x, yy);
    const value = (t: string, x: number, yy: number, w = 230) => doc.fillColor(COLORS.text).font("Helvetica").fontSize(11).text(t, x, yy, { width: w });

    label("Billed to", left, y);
    value(data.customer.name, left, y + 14);
    doc.fillColor(COLORS.muted).fontSize(10).text(
      [data.customer.email, data.customer.phone, data.customer.address].filter(Boolean).join("\n"),
      left,
      y + 30,
      { width: 230 },
    );

    // seller registration details, when set in Settings → Invoicing
    const reg = [data.seller.legalName, data.seller.vatRegistrationNo && `BIN ${data.seller.vatRegistrationNo}`, data.seller.tradeLicenseNo && `Trade licence ${data.seller.tradeLicenseNo}`].filter(Boolean).join("  ·  ");
    if (reg) doc.fillColor(COLORS.muted).font("Helvetica").fontSize(8).text(reg, left, 116, { width: right - left - 90 });

    label("Issue date", 320, y);
    value(day(data.issuedAt), 320, y + 14, 120);
    label("Transaction", 320, y + 40);
    value(data.transactionId, 320, y + 54, 180);

    // items table
    y = 245;
    doc.rect(left, y, width, 26).fill(COLORS.soft);
    doc.fillColor(COLORS.muted).font("Helvetica-Bold").fontSize(9);
    doc.text("DESCRIPTION", left + 10, y + 9);
    doc.text("PRICE", left + 280, y + 9, { width: 70, align: "right" });
    doc.text("QTY", left + 355, y + 9, { width: 40, align: "right" });
    doc.text("AMOUNT", left + 400, y + 9, { width: width - 410, align: "right" });

    y += 36;
    doc.fillColor(COLORS.text).font("Helvetica-Bold").fontSize(11).text(data.tour.title, left + 10, y, { width: 260 });
    const titleHeight = doc.heightOfString(data.tour.title, { width: 260 });
    doc.font("Helvetica").fontSize(9).fillColor(COLORS.muted).text(
      [data.tour.location, `${day(data.tour.startDate)}${data.tour.endDate ? ` – ${day(data.tour.endDate)}` : ""}`].filter(Boolean).join(" · "),
      left + 10,
      y + titleHeight + 3,
      { width: 260 },
    );
    doc.fillColor(COLORS.text).fontSize(11);
    doc.text(money(data.unitPrice), left + 250, y, { width: 100, align: "right" });
    doc.text(String(data.guests), left + 355, y, { width: 40, align: "right" });
    doc.text(money(data.subtotal), left + 400, y, { width: width - 410, align: "right" });

    y += Math.max(40, titleHeight + 24);
    doc.moveTo(left, y).lineTo(right, y).strokeColor(COLORS.border).stroke();

    // totals
    y += 14;
    const total = (t: string, v: string, bold = false) => {
      doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(bold ? 13 : 11).fillColor(bold ? COLORS.text : COLORS.muted);
      doc.text(t, left + 280, y, { width: 115, align: "right" });
      doc.fillColor(COLORS.text).text(v, left + 400, y, { width: width - 410, align: "right" });
      y += bold ? 24 : 20;
    };
    total("Subtotal", money(data.subtotal));
    if (data.discount > 0) total(`Discount${data.couponCode ? ` (${data.couponCode})` : ""}`, `- ${money(data.discount)}`);
    total("Taxes & fees", money(0));
    total("Total paid", money(data.amount), true);

    // footer
    doc.font("Helvetica").fontSize(9).fillColor(COLORS.muted);
    doc.text(
      `Paid securely via SSLCommerz. ${data.seller.note ?? ""}\n${data.seller.name} · ${data.seller.address} · ${data.seller.email} · ${data.seller.phone}`,
      left,
      doc.page.height - 110,
      { width, align: "center" },
    );
    doc.end();
  });

/** Loads a paid booking and builds its invoice data. Throws if not allowed / not paid. */
export const getInvoiceData = async (bookingId: string, requester?: { id: string; role: string }): Promise<InvoiceData> => {
  const booking = await Booking.findById(bookingId)
    .populate<{ user: { _id: unknown; name: string; email: string; phone?: string; address?: string } }>("user", "name email phone address")
    .populate<{ tour: { title: string; startDate?: Date; endDate?: Date; location?: string; costFrom?: number } }>("tour", "title startDate endDate location costFrom")
    .populate<{ payment: { _id: unknown; status: string; amount: number; originalAmount?: number; discount?: number; couponCode?: string; transactionId: string; updatedAt: Date } }>("payment");

  if (!booking) throw new AppError(httpStatus.NOT_FOUND, "Booking not found");

  if (requester) {
    const isAdmin = requester.role === "ADMIN" || requester.role === "SUPER_ADMIN";
    if (!isAdmin && String(booking.user?._id) !== requester.id) {
      throw new AppError(httpStatus.FORBIDDEN, "You can only download invoices for your own bookings");
    }
  }
  if (!booking.payment || booking.payment.status !== PAYMENT_STATUS.PAID) {
    throw new AppError(httpStatus.BAD_REQUEST, "An invoice is available once the booking is paid");
  }

  const issuedAt = booking.payment.updatedAt ?? new Date();
  const { company, billing } = await getSettings();
  return {
    seller: {
      name: company.name,
      tagline: company.tagline,
      legalName: company.legalName,
      email: company.email,
      phone: company.phone,
      address: company.address,
      vatRegistrationNo: billing.vatRegistrationNo,
      tradeLicenseNo: billing.tradeLicenseNo,
      note: billing.invoiceNote,
    },
    invoiceNo: invoiceNumber(String(booking.payment._id), issuedAt, billing.invoicePrefix),
    issuedAt,
    transactionId: booking.payment.transactionId,
    customer: {
      name: booking.user?.name ?? "Customer",
      email: booking.user?.email ?? "",
      phone: booking.user?.phone,
      address: booking.user?.address,
    },
    tour: {
      title: booking.tour?.title ?? "Tour",
      startDate: booking.tour?.startDate,
      endDate: booking.tour?.endDate,
      location: booking.tour?.location,
    },
    unitPrice: (booking.payment.originalAmount ?? booking.payment.amount) / booking.guestCount,
    guests: booking.guestCount,
    subtotal: booking.payment.originalAmount ?? booking.payment.amount,
    discount: booking.payment.discount ?? 0,
    couponCode: booking.payment.couponCode,
    amount: booking.payment.amount,
  };
};
