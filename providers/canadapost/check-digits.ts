import { checkDigits, type CheckDigitFormat } from "../../provider/api.js";

/** The formats of this carrier's numbers that carry a check digit (moved from the shared rules). */
const FORMATS: readonly CheckDigitFormat[] = [
  // Canada Post (16)
  {
    pattern: /^(?<SerialNumber>(?<OriginId>([0-9]){7})([0-9]){8})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 3,
      odds_multiplier: 1,
      reverse: false,
    },
  },
  // S10 (CA)
  {
    pattern:
      /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>CA)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 },
  },
];

/** The provider's `checkTrackingNumber`: its check digits (server decision record 0008). */
export function checkTrackingNumber(number: string): boolean | null {
  return checkDigits(number, FORMATS);
}
