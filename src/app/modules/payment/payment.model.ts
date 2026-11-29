import { model, Schema } from "mongoose";
import { IPayment, PAYMENT_STATUS } from "./payment.interface";


const paymentSchema = new Schema<IPayment>(
  {
   booking: {
      type: Schema.Types.ObjectId,
      ref: "Booking",
      required: true,
      unique: true,
    },
    transactionId: {
        type: String,
        required: true,
        unique: true,
    },
    status: {
        type: String,
        enum: Object.values(PAYMENT_STATUS),
        default: PAYMENT_STATUS.UNPAID,
    },
    amount: {
        type: Number,
        required: true,
    },
    originalAmount: { type: Number },
    discount: { type: Number, default: 0 },
    couponCode: { type: String },
    paymentGatewayData: {
        type: Schema.Types.Mixed,
    },
    invoiceUrl: {
        type: String
    },
    // set when an admin refunds the payment through SSLCommerz
    refund: {
        refundTransId: String,
        refundRefId: String,
        amount: Number,
        remarks: String,
        status: { type: String, enum: ["processing", "refunded", "cancelled"] },
        requestedAt: Date,
        refundedOn: Date,
        by: { type: Schema.Types.ObjectId, ref: "User" },
    },

  },
  {
    timestamps: true,
    versionKey: false,
  },
);


export const Payment = model<IPayment>("Payment", paymentSchema);
