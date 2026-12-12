import { checkDigits, type CheckDigitFormat } from "../../provider/api.js";

/** The formats of this carrier's numbers that carry a check digit (moved from the shared rules). */
const FORMATS: readonly CheckDigitFormat[] = [
  // OnTrac
  {
    pattern: /^C(?<SerialNumber>([0-9]){13})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 1,
      odds_multiplier: 2,
      reverse: false,
    },
    prepend: { when: /^(?!4).+$/u, digits: "4" },
  },
  // OnTrac D
  {
    pattern: /^D(?<SerialNumber>([0-9]){13})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 1,
      odds_multiplier: 2,
      reverse: false,
    },
    prepend: { when: /^(?!5).+$/u, digits: "5" },
  },
];

/** The provider's `checkTrackingNumber`: its check digits (server decision record 0008). */
export function checkTrackingNumber(number: string): boolean | null {
  return checkDigits(number, FORMATS);
}
