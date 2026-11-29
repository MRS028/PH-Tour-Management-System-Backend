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
// these three are called by SSLCommerz, so they stay public
router.post("/success", PaymentController.successPayment);
router.post("/fail", PaymentController.failPayment);
router.post("/cancel", PaymentController.cancelPayment);


export const PaymentRoutes = router;
