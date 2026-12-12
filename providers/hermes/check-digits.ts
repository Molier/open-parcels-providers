import { checkDigits, type CheckDigitFormat } from "../../provider/api.js";

/** The formats of this carrier's numbers that carry a check digit (moved from the shared rules). */
const FORMATS: readonly CheckDigitFormat[] = [
  // Hermes (14)
  {
    pattern: /^(?<SerialNumber>([0-9]){13})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 3,
      odds_multiplier: 1,
      reverse: false,
    },
  },
];

/** The provider's `checkTrackingNumber`: its check digits (server decision record 0008). */
export function checkTrackingNumber(number: string): boolean | null {
  return checkDigits(number, FORMATS);
}
