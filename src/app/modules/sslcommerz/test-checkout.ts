import crypto from "crypto";
import { Request, Response, Router } from "express";
import { envVars } from "../../config/env";
import { Payment } from "../payment/payment.model";
import { PAYMENT_STATUS } from "../payment/payment.interface";

/*
 * Local test checkout — DEVELOPMENT ONLY.
 *
 * The SSLCommerz sandbox sometimes goes down for hours (every API call answers HTTP 500, even for
 * SSLCommerz's own public test store). With PAYMENT_TEST_CHECKOUT set, bookings can still be paid
 * end to end on a local page that posts to the same /payment/success|fail|cancel endpoints.
 *
 *   PAYMENT_TEST_CHECKOUT=fallback  use it only when SSLCommerz can't start a payment
 *   PAYMENT_TEST_CHECKOUT=always    never call SSLCommerz
 *   (unset / off)                   normal SSLCommerz only
 *
 * It is always off when NODE_ENV=production or the gateway URL isn't the sandbox, whatever the
 * setting says. A test payment is only accepted with a token signed by this server (HMAC of the
 * transaction id and amount), so a made-up val_id can't mark a booking paid.
 */

type Mode = "off" | "fallback" | "always";

export const testCheckoutMode = (): Mode => {
  const mode = (envVars.SSL.PAYMENT_TEST_CHECKOUT ?? "off") as Mode;
  if (mode === "off" || !["fallback", "always"].includes(mode)) return "off";
  if (envVars.NODE_ENV === "production" || !/sandbox/i.test(envVars.SSL.SSL_COMMERZ_PAYMNET_API)) return "off";
  return mode;
};

const PREFIX = "TESTPAY-";
const sign = (transactionId: string, amount: number) =>
  crypto.createHmac("sha256", `${envVars.JWT_SECRET}:test-checkout`).update(`${transactionId}|${Math.round(amount)}`).digest("hex").slice(0, 32);

/** The val_id the test page posts back on "Pay". */
const testValId = (transactionId: string, amount: number) => `${PREFIX}${sign(transactionId, amount)}`;

export const isTestValId = (valId: string) => valId.startsWith(PREFIX);

/** Stand-in for SSLCommerz's validation API. Only valid while test checkout is on and the signature matches. */
export const validateTestPayment = (valId: string, transactionId: string, amount: number) => {
  const expected = testValId(transactionId, amount);
  const valid =
    testCheckoutMode() !== "off" &&
    valId.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(valId), Buffer.from(expected));
  return {
    valid,
    // shaped like SSLCommerz's answer so invoices and reports keep working; test_payment marks it
    data: valid
      ? { status: "VALIDATED", tran_id: transactionId, val_id: valId, amount: String(amount), currency: "BDT", card_type: "TEST-Checkout", test_payment: true, tran_date: new Date().toISOString() }
      : null,
  };
};

/** Where the traveler is sent instead of SSLCommerz. */
export const testCheckoutUrl = (transactionId: string) => {
  const success = new URL(envVars.SSL.SSL_COMMERZ_SUCCESS_BACKEND_URL);
  return `${success.origin}${success.pathname.replace(/\/success\/?$/, "")}/test-checkout/${encodeURIComponent(transactionId)}`;
};

/* ---------------------------------- page ---------------------------------- */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

const page = (title: string, body: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)}</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1f17;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#0f172a}
  .card{width:min(420px,92vw);background:#fff;border-radius:18px;padding:28px;box-shadow:0 30px 80px -30px rgba(0,0,0,.6)}
  .tag{display:inline-block;background:#fef3c7;color:#92400e;border-radius:999px;padding:4px 10px;font-size:12px;font-weight:700;letter-spacing:.02em}
  h1{font-size:22px;margin:14px 0 4px}.muted{color:#64748b;font-size:14px;line-height:1.5}
  dl{display:grid;grid-template-columns:auto 1fr;gap:8px 16px;margin:18px 0;padding:14px;background:#f8fafc;border-radius:12px;font-size:14px}
  dt{color:#64748b}dd{margin:0;text-align:right;font-weight:600;word-break:break-all}
  .amount{font-size:28px;font-weight:800;color:#006A4E}
  form{margin:0}button{width:100%;border:0;border-radius:12px;padding:13px;font-size:15px;font-weight:700;cursor:pointer;margin-top:10px}
  .pay{background:#006A4E;color:#fff}.fail{background:#fee2e2;color:#b91c1c}.cancel{background:#f1f5f9;color:#334155}
</style></head><body><main class="card">${body}</main></body></html>`;

const backend = (kind: "SUCCESS" | "FAIL" | "CANCEL") =>
  ({ SUCCESS: envVars.SSL.SSL_COMMERZ_SUCCESS_BACKEND_URL, FAIL: envVars.SSL.SSL_COMMERZ_FAIL_BACKEND_URL, CANCEL: envVars.SSL.SSL_COMMERZ_CANCEL_BACKEND_URL })[kind];

const button = (kind: "SUCCESS" | "FAIL" | "CANCEL", transactionId: string, amount: number, label: string, cls: string, valId?: string) => {
  const url = `${backend(kind)}?${new URLSearchParams({ transactionId, amount: String(amount), status: kind.toLowerCase() === "success" ? "success" : kind.toLowerCase() })}`;
  return `<form method="post" action="${esc(url)}">
    <input type="hidden" name="tran_id" value="${esc(transactionId)}"><input type="hidden" name="amount" value="${amount}">
    <input type="hidden" name="status" value="${kind === "SUCCESS" ? "VALID" : kind === "FAIL" ? "FAILED" : "CANCELLED"}">
    ${valId ? `<input type="hidden" name="val_id" value="${esc(valId)}">` : ""}
    <button class="${cls}" type="submit">${esc(label)}</button></form>`;
};

export const TestCheckoutRoutes = Router();

// GET /payment/test-checkout/:transactionId → local stand-in for the SSLCommerz payment page
TestCheckoutRoutes.get("/test-checkout/:transactionId", async (req: Request, res: Response) => {
  if (testCheckoutMode() === "off") return res.status(404).send("Not found");
  const transactionId = req.params.transactionId;
  const payment = await Payment.findOne({ transactionId }).populate<{ booking: { tour?: { title?: string } } }>({ path: "booking", populate: { path: "tour", select: "title" } });
  if (!payment) return res.status(404).type("html").send(page("Payment not found", `<h1>Payment not found</h1><p class="muted">This payment link is old. Start the payment again from My bookings.</p>`));
  if (payment.status !== PAYMENT_STATUS.PENDING && payment.status !== PAYMENT_STATUS.UNPAID) {
    return res.type("html").send(page("Already handled", `<h1>This payment is ${esc(payment.status)}</h1><p class="muted">Go back to My bookings to see it.</p>`));
  }
  const amount = payment.amount;
  // the buttons post here, and the success/fail handlers then redirect to the website
  res.setHeader(
    "Content-Security-Policy",
    `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${new URL(envVars.FRONTEND_URL).origin}; frame-ancestors 'none'; base-uri 'none'`,
  );
  res.type("html").send(
    page(
      "Test checkout · TourPro",
      `<span class="tag">TEST MODE — no real money</span>
       <h1>Test checkout</h1>
       <p class="muted">The SSLCommerz sandbox isn't available, so this local page stands in for it. Pick what should happen to this payment.</p>
       <dl><dt>Tour</dt><dd>${esc(payment.booking?.tour?.title ?? "Tour booking")}</dd><dt>Transaction</dt><dd>${esc(transactionId)}</dd><dt>Amount</dt><dd class="amount">৳${amount.toLocaleString("en-IN")}</dd></dl>
       ${button("SUCCESS", transactionId, amount, "Pay (test)", "pay", testValId(transactionId, amount))}
       ${button("FAIL", transactionId, amount, "Simulate a failed payment", "fail")}
       ${button("CANCEL", transactionId, amount, "Cancel", "cancel")}`,
    ),
  );
});
