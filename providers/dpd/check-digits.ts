import { checkDigits, type CheckDigitFormat } from "../../provider/api.js";

/** The formats of this carrier's numbers that carry a check digit (moved from the shared rules). */
const FORMATS: readonly CheckDigitFormat[] = [
  // DPD (28)
  {
    pattern:
      /^(?<SerialNumber>(?<DestinationZip>([0-9]){7})([0-9]){14}(?<ServiceType>([0-9]){3})(?<CountryCode>([0-9]){3}))(?<CheckDigit>[0-9A-Z])$/u,
    checksum: { name: "mod_37_36", modulo: 36, alphabet: "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ" },
  },
  // DPD (14)
  {
    pattern: /^(?<SerialNumber>([0-9]){14})(?<CheckDigit>[0-9A-Z])$/u,
    checksum: { name: "mod_37_36", modulo: 36, alphabet: "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ" },
  },
];

/** The provider's `checkTrackingNumber`: its check digits (server decision record 0008). */
export function checkTrackingNumber(number: string): boolean | null {
  return checkDigits(number, FORMATS);
}
