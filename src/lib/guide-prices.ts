import { PRICES_CHECKED_AT } from "@/content/booking-system-prices";
import { amountForPlan } from "../../supabase/functions/_shared/saas-stripe";

/** Priser till guiderna. Kronor exkl. moms, alltid från det som kassan tar betalt. */
const kr = (ore: number) => (ore / 100).toLocaleString("sv-SE");

export const BOOKING_MONTH = kr(amountForPlan("booking", "month"));
export const BOOKING_YEAR = kr(amountForPlan("booking", "year"));
export const ALL_MONTH = kr(amountForPlan("all", "month"));
export const ALL_YEAR = kr(amountForPlan("all", "year"));

/** 200 öre per levererat sms, se supabase/functions/_shared/sms-usage.ts. */
export const SMS_PRICE_KR = 2;

export const SIRVOY_CHECKED_DATE = new Intl.DateTimeFormat("sv-SE", {
  dateStyle: "long",
  timeZone: "UTC",
}).format(new Date(PRICES_CHECKED_AT));
