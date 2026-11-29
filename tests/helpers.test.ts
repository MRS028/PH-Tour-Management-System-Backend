import { describe, expect, it } from "vitest";
import { slugify } from "../src/app/utils/slugify";
import { emailLayout } from "../src/app/utils/emailLayout";
import { invoiceNumber } from "../src/app/modules/payment/invoice.service";
import { ReviewService } from "../src/app/modules/review/review.service";
import { BOOKING_STATUS } from "../src/app/modules/booking/booking.interface";

describe("slugify", () => {
  it("makes lowercase, dash-separated slugs", () => {
    expect(slugify("Cox's Bazar Beach Escape")).toMatch(/^[a-z0-9-]+$/);
    expect(slugify("Old Dhaka & Sonargaon")).toContain("old-dhaka");
  });
});

describe("invoiceNumber", () => {
  it("is INV-YYYYMM-<6 chars of the payment id>", () => {
    const n = invoiceNumber("6b0b77168701240ccbd5f2fb", new Date("2026-11-29T10:00:00Z"));
    expect(n).toMatch(/^INV-202611-[A-Z0-9]{6}$/);
  });
});

describe("emailLayout", () => {
  it("escapes HTML in user-provided text", () => {
    const { html, text } = emailLayout({ title: "Hi <b>there</b>", intro: '<script>alert("x")</script>' });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(text).toContain("Hi <b>there</b>"); // plain-text part stays readable
  });
});

describe("review eligibility", () => {
  const past = new Date(Date.now() - 86400000);
  const future = new Date(Date.now() + 86400000);
  it("allows completed trips and confirmed trips that have ended", () => {
    expect(ReviewService.isReviewable(BOOKING_STATUS.COMPLETED)).toBe(true);
    expect(ReviewService.isReviewable(BOOKING_STATUS.CONFIRMED, past)).toBe(true);
  });
  it("blocks unpaid, cancelled and upcoming trips", () => {
    expect(ReviewService.isReviewable(BOOKING_STATUS.PENDING, past)).toBe(false);
    expect(ReviewService.isReviewable(BOOKING_STATUS.CANCELLED, past)).toBe(false);
    expect(ReviewService.isReviewable(BOOKING_STATUS.CONFIRMED, future)).toBe(false);
  });
});
