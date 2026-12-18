/**
 * What the first enrollment code screen shows, shared by the Full view (pages/OTPVerification.tsx) and the Patient view
 * (skins/patient/OTPVerification.tsx). There is no phone-number step: the code goes to the number on file.
 */
import type { Pharmacy } from "@/engine/types";

/** The code the first enrollment screen asks for. Eight digits, one box each. */
export const ENROLLMENT_CODE = "83145897";

/**
 * The number the "Wrong number?" line shows when no pharmacy is assigned. The code step runs at enrollment, before a
 * pharmacy is assigned in most scenarios, so this is the number most demos show. One place to change it.
 */
export const DEFAULT_PHARMACY_PHONE = "866-930-4146";

/** The last four digits of the number on file. Never the full number. Empty when the number has fewer than four digits. */
export function lastFourDigits(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 4 ? digits.slice(-4) : "";
}

/** The assigned pharmacy's phone number when there is one, else the default. */
export function pharmacyPhone(selectedPharmacy: Pharmacy | null | undefined): string {
  return selectedPharmacy?.phone?.trim() || DEFAULT_PHARMACY_PHONE;
}
