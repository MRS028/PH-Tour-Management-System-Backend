import { Types } from "mongoose";

export enum PAYMENT_STATUS {
    PENDING = 'pending',
    UNPAID = 'unpaid',
    PAID = 'paid',
    CANCELLED = 'cancelled',
    SUCCESS = 'success',
    FAILED = 'failed',
    REFUNDED = 'refunded'
}

export interface IRefund {
   refundTransId: string;
   refundRefId?: string;
   amount: number;
   remarks: string;
   status: "processing" | "refunded" | "cancelled";
   requestedAt: Date;
   refundedOn?: Date;
   by?: Types.ObjectId | string;
}

export interface IPayment {
   booking: Types.ObjectId;
   transactionId: string;
   status: PAYMENT_STATUS;
   amount: number;
   /** price before the promo code; amount is what's actually charged */
   originalAmount?: number;
   discount?: number;
   couponCode?: string;
   // eslint-disable-next-line @typescript-eslint/no-explicit-any
   paymentGatewayData?: any;
   invoiceUrl?: string;
   refund?: IRefund;
   createdAt: Date;
   updatedAt: Date;
}