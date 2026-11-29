import httpStatus from "http-status-codes";
import { envVars } from "../../config/env";
import AppError from "../../errorHelpers/AppError";
import { isSmtpConfigured } from "../../utils/sendEmail";
import { Payment } from "../payment/payment.model";
import { PAYMENT_STATUS } from "../payment/payment.interface";
import { BillingSettings, CompanySettings, DEFAULT_SETTINGS, Settings, VerificationMode } from "./settings.model";

let cache: { value: typeof DEFAULT_SETTINGS; at: number } | null = null;

/** Current settings merged over the defaults (cached for a minute; used by invoices on every download). */
export const getSettings = async () => {
  if (cache && Date.now() - cache.at < 60_000) return cache.value;
  const doc = await Settings.findOne({ key: "main" }).lean();
  const value = {
    company: { ...DEFAULT_SETTINGS.company, ...clean(doc?.company) },
    billing: { ...DEFAULT_SETTINGS.billing, ...clean(doc?.billing) },
    verification: { ...DEFAULT_SETTINGS.verification, ...clean(doc?.verification) },
  };
  cache = { value, at: Date.now() };
  return value;
};

const clean = <T extends object>(o?: T) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== "")) as Partial<T>;

const text = (v: unknown, field: string, { required = false, max = 200 } = {}) => {
  const s = v === undefined || v === null ? "" : String(v).trim();
  if (!s && required) throw new AppError(httpStatus.BAD_REQUEST, `${field} is required`);
  if (s.length > max) throw new AppError(httpStatus.BAD_REQUEST, `${field} is too long (${max} characters max)`);
  return s;
};

const updateCompany = async (b: Record<string, unknown>) => {
  const email = text(b.email, "Email", { required: true, max: 120 }).toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new AppError(httpStatus.BAD_REQUEST, "Enter a valid email address");
  const website = text(b.website, "Website", { max: 200 });
  if (website && !/^https?:\/\//.test(website)) throw new AppError(httpStatus.BAD_REQUEST, "Website must start with http:// or https://");
  const company: CompanySettings = {
    name: text(b.name, "Company name", { required: true, max: 80 }),
    legalName: text(b.legalName, "Legal name", { max: 120 }),
    tagline: text(b.tagline, "Tagline", { max: 120 }),
    email,
    phone: text(b.phone, "Phone", { required: true, max: 30 }),
    address: text(b.address, "Address", { required: true, max: 200 }),
    website,
    supportHours: text(b.supportHours, "Support hours", { max: 80 }),
  };
  await Settings.updateOne({ key: "main" }, { $set: { company } }, { upsert: true });
  cache = null;
  return (await getSettings()).company;
};

const updateBilling = async (b: Record<string, unknown>) => {
  const prefix = text(b.invoicePrefix, "Invoice prefix", { required: true, max: 8 }).toUpperCase();
  if (!/^[A-Z0-9]{2,8}$/.test(prefix)) throw new AppError(httpStatus.BAD_REQUEST, "Invoice prefix must be 2–8 letters or numbers");
  const billing: BillingSettings = {
    invoicePrefix: prefix,
    vatRegistrationNo: text(b.vatRegistrationNo, "VAT registration (BIN)", { max: 30 }),
    tradeLicenseNo: text(b.tradeLicenseNo, "Trade licence", { max: 40 }),
    invoiceNote: text(b.invoiceNote, "Invoice note", { max: 300 }),
  };
  await Settings.updateOne({ key: "main" }, { $set: { billing } }, { upsert: true });
  cache = null;
  return (await getSettings()).billing;
};

const updateVerification = async (b: Record<string, unknown>) => {
  const mode = b.mode as VerificationMode;
  if (!["off", "optional", "required"].includes(mode)) throw new AppError(httpStatus.BAD_REQUEST, "Mode must be off, optional or required");
  await Settings.updateOne({ key: "main" }, { $set: { verification: { mode } } }, { upsert: true });
  cache = null;
  return (await getSettings()).verification;
};

/** Admin view: saved settings plus read-only status of the payment gateway and other services. */
const adminView = async () => {
  const settings = await getSettings();
  const storeId = envVars.SSL.SSL_COMMERZ_STORE_ID ?? "";
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const [lastPaid, month] = await Promise.all([
    Payment.findOne({ status: PAYMENT_STATUS.PAID }).sort("-updatedAt").select("updatedAt amount"),
    Payment.aggregate<{ total: number; count: number; discount: number }>([
      { $match: { status: PAYMENT_STATUS.PAID, updatedAt: { $gte: monthStart } } },
      { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 }, discount: { $sum: { $ifNull: ["$discount", 0] } } } },
    ]),
  ]);
  return {
    ...settings,
    gateway: {
      provider: "SSLCommerz",
      mode: /sandbox/i.test(envVars.SSL.SSL_COMMERZ_PAYMNET_API) ? "sandbox" : "live",
      storeId: storeId ? `${storeId.slice(0, 4)}…${storeId.slice(-2)}` : null,
      ipnConfigured: !!envVars.SSL.SSL_COMMERZ_IPN_URL,
      lastPaymentAt: lastPaid?.updatedAt ?? null,
      thisMonth: { collected: month[0]?.total ?? 0, payments: month[0]?.count ?? 0, discounts: month[0]?.discount ?? 0 },
    },
    services: {
      email: isSmtpConfigured ? "configured" : "console only (development)",
      aiAssistant: envVars.AI.API_KEY ? `on (${envVars.AI.MODEL})` : "off",
    },
  };
};

/** Public subset for the footer and contact page. */
const publicView = async () => {
  const { company, verification } = await getSettings();
  return { verificationMode: verification.mode, name: company.name, tagline: company.tagline, email: company.email, phone: company.phone, address: company.address, website: company.website, supportHours: company.supportHours };
};

export const SettingsService = { adminView, publicView, updateCompany, updateBilling, updateVerification };
