import express from "express";
import { PaymentController } from "./payment.controller";
import { checkAuth } from "../../middlewares/checkAuth";
import { Role } from "../user/user.interface";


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
// these are called by SSLCommerz, so they stay public
router.post("/success", PaymentController.successPayment);
router.post("/fail", PaymentController.failPayment);
router.post("/cancel", PaymentController.cancelPayment);
// IPN: SSLCommerz confirms payments here even if the browser never comes back
router.post("/ipn", PaymentController.ipnPayment);


export const PaymentRoutes = router;
