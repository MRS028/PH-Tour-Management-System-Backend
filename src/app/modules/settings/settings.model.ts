import { model, Schema } from "mongoose";

export interface CompanySettings {
  name: string;
  legalName?: string;
  tagline?: string;
  email: string;
  phone: string;
  address: string;
  website?: string;
  supportHours?: string;
}

export interface BillingSettings {
  /** invoice numbers look like <prefix>-YYYYMM-XXXXXX */
  invoicePrefix: string;
  /** VAT registration (BIN) printed on invoices */
  vatRegistrationNo?: string;
  tradeLicenseNo?: string;
  /** printed at the bottom of every invoice */
  invoiceNote?: string;
}

/** off: no ID check · optional: travelers may verify (shown as a badge) · required: needed before any booking */
export type VerificationMode = "off" | "optional" | "required";
export interface VerificationSettings {
  mode: VerificationMode;
}

interface ISettings {
  key: "main";
  company: CompanySettings;
  billing: BillingSettings;
  verification: VerificationSettings;
}

export const DEFAULT_SETTINGS: Omit<ISettings, "key"> = {
  company: {
    name: "TourPro",
    tagline: "Small-group tours across Bangladesh",
    email: "hello@tourpro.app",
    phone: "+880 1700 000 000",
    address: "House 12, Road 5, Gulshan, Dhaka",
    supportHours: "Sat–Thu, 9am–8pm",
  },
  billing: {
    invoicePrefix: "INV",
    invoiceNote: "Please carry this invoice (printed or on your phone) on the day of departure.",
  },
  verification: { mode: "optional" },
};

const settingsSchema = new Schema<ISettings>(
  {
    key: { type: String, default: "main", unique: true },
    company: {
      name: String,
      legalName: String,
      tagline: String,
      email: String,
      phone: String,
      address: String,
      website: String,
      supportHours: String,
    },
    billing: {
      invoicePrefix: String,
      vatRegistrationNo: String,
      tradeLicenseNo: String,
      invoiceNote: String,
    },
    verification: {
      mode: { type: String, enum: ["off", "optional", "required"] },
    },
  },
  { timestamps: true, versionKey: false },
);

export const Settings = model<ISettings>("Settings", settingsSchema);
