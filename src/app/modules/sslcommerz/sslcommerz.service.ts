import httpStatus from "http-status-codes";
import { envVars } from "../../config/env";
import AppError from "../../errorHelpers/AppError";
import { ISslCommerz } from "./sslcommerz.interface";
import axios from "axios";
import { isTestValId, testCheckoutMode, testCheckoutUrl, validateTestPayment } from "./test-checkout";

/** What the rest of the app gets back from a test checkout (same shape as SSLCommerz's answer). */
const testSession = (transactionId: string) => ({ status: "SUCCESS", GatewayPageURL: testCheckoutUrl(transactionId), testCheckout: true });

const sslPaymentInit = async (payload: ISslCommerz) => {
  const testMode = testCheckoutMode();
  if (testMode === "always") return testSession(payload.transactionId);
  try {
    const data = {
      store_id: envVars.SSL.SSL_COMMERZ_STORE_ID,
      store_passwd: envVars.SSL.SSL_COMMERZ_STORE_PASSWORD,
      total_amount: payload.amount,
      currency: "BDT",
      tran_id: payload.transactionId,
      success_url: `${envVars.SSL.SSL_COMMERZ_SUCCESS_BACKEND_URL}?transactionId=${payload.transactionId}&amount=${payload.amount}&status=success`,
      fail_url: `${envVars.SSL.SSL_COMMERZ_FAIL_BACKEND_URL}?transactionId=${payload.transactionId}&amount=${payload.amount}&status=fail`,
      cancel_url: `${envVars.SSL.SSL_COMMERZ_CANCEL_BACKEND_URL}?transactionId=${payload.transactionId}&amount=${payload.amount}&status=cancel`,
      // only sent when configured: SSLCommerz must be able to reach it (not localhost)
      ...(envVars.SSL.SSL_COMMERZ_IPN_URL ? { ipn_url: envVars.SSL.SSL_COMMERZ_IPN_URL } : {}),
      shipping_method: "N/A",
      product_name: "Tour",
      product_category: "Service",
      product_profile: "general",
      cus_name: payload.name,
      cus_email: payload.email,
      cus_add1: payload.address,
      cus_add2: "N/A",
      cus_city: "Dhaka",
      cus_state: "Dhaka",
      cus_postcode: "1000",
      cus_country: "Bangladesh",
      cus_phone: payload.phone,
      cus_fax: "01711111111",
      ship_name: "N/A",
      ship_add1: "N/A",
      ship_add2: "N/A",
      ship_city: "N/A",
      ship_state: "N/A",
      ship_postcode: 1000,
      ship_country: "N/A",
    };

    const response = await axios({
      method: "POST",
      url: envVars.SSL.SSL_COMMERZ_PAYMNET_API,
      data: data,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      timeout: 30000,
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = response.data as any;
    if (result?.status !== "SUCCESS" || !result?.GatewayPageURL) {
      throw new AppError(
        httpStatus.BAD_GATEWAY,
        `SSLCommerz rejected the payment: ${result?.failedreason ?? "unknown reason"}`,
      );
    }
    return result;
  } catch (error) {
    if (error instanceof AppError) throw error;
    // keep the real cause in the server log; tell the traveler what it means for them
    const status = (error as { response?: { status?: number } }).response?.status;
    const code = (error as { code?: string }).code;
    // eslint-disable-next-line no-console
    console.error(`SSLCommerz init failed: ${status ? `HTTP ${status}` : code ?? "network error"} from ${envVars.SSL.SSL_COMMERZ_PAYMNET_API}`);
    if (testMode === "fallback") {
      // eslint-disable-next-line no-console
      console.warn(`Using the local test checkout for ${payload.transactionId} (PAYMENT_TEST_CHECKOUT=fallback)`);
      return testSession(payload.transactionId);
    }
    throw new AppError(
      httpStatus.BAD_GATEWAY,
      status && status >= 500
        ? "The payment gateway (SSLCommerz) is having problems right now. Nothing was charged — please try again in a few minutes."
        : "Couldn't connect to the payment gateway (SSLCommerz). Nothing was charged — please check your connection and try again.",
      { code: "PAYMENT_GATEWAY_DOWN" },
    );
  }
};

/**
 * Confirms a payment with SSLCommerz's validation API (server to server).
 * Never trust the callback alone — anyone could call /payment/success with a made-up transactionId.
 */
const validatePayment = async (valId: string, transactionId: string, amount: number) => {
  if (isTestValId(valId)) return validateTestPayment(valId, transactionId, amount);
  try {
    const { data } = await axios.get<{ status?: string; tran_id?: string; amount?: string }>(envVars.SSL.SSL_COMMERZ_VALIDATION_API, {
      params: {
        val_id: valId,
        store_id: envVars.SSL.SSL_COMMERZ_STORE_ID,
        store_passwd: envVars.SSL.SSL_COMMERZ_STORE_PASSWORD,
        format: "json",
      },
    });
    const valid =
      (data?.status === "VALID" || data?.status === "VALIDATED") &&
      data?.tran_id === transactionId &&
      Math.round(Number(data?.amount)) === Math.round(amount);
    return { valid, data };
  } catch {
    return { valid: false, data: null };
  }
};

export const SSLService = {
  sslPaymentInit,
  validatePayment,
};
