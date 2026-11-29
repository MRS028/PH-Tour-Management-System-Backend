import express from "express";
import { PaymentController } from "./payment.controller";
import { checkAuth } from "../../middlewares/checkAuth";
import { Role } from "../user/user.interface";
import { TestCheckoutRoutes } from "../sslcommerz/test-checkout";


const router = express.Router();


router.post(
  "/init-payment/:bookingId",
  checkAuth(...Object.values(Role)),
  PaymentController.initPayment,
);
// invoice PDF for a paid booking (owner or admin)
router.get(
  "/invoice/:bookingId",
  checkAuth(...Object.values(Role)),
  PaymentController.downloadInvoice,
);
// refunds (admin)
router.post("/refund/:bookingId", checkAuth(Role.ADMIN, Role.SUPER_ADMIN), PaymentController.refund);
router.get("/refund/:bookingId/status", checkAuth(Role.ADMIN, Role.SUPER_ADMIN), PaymentController.refundStatus);
// these are called by SSLCommerz, so they stay public
router.post("/success", PaymentController.successPayment);
router.post("/fail", PaymentController.failPayment);
router.post("/cancel", PaymentController.cancelPayment);
// IPN: SSLCommerz confirms payments here even if the browser never comes back
router.post("/ipn", PaymentController.ipnPayment);
// development-only stand-in for the SSLCommerz page (404 unless PAYMENT_TEST_CHECKOUT is on)
router.use(TestCheckoutRoutes);


export const PaymentRoutes = router;
