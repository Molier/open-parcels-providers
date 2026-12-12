import { checkDigits, type CheckDigitFormat } from "../../provider/api.js";

/** The formats of this carrier's numbers that carry a check digit (moved from the shared rules). */
const FORMATS: readonly CheckDigitFormat[] = [
  // DHL Express
  {
    pattern: /^(?<SerialNumber>([0-9]){9,10})(?<CheckDigit>([0-9]))$/u,
    checksum: { name: "mod7", modulo: 7 },
  },
  // DHL Paket (NVE)
  {
    pattern: /^(?<SerialNumber>00340434([0-9]){11})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 3,
      odds_multiplier: 1,
      reverse: false,
    },
  },
  // DHL Paket (customer SSCC)
  {
    pattern: /^(?<SerialNumber>00([0-9]){17})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 3,
      odds_multiplier: 1,
      reverse: false,
    },
  },
  // DHL Paket (12)
  {
    pattern: /^(?<SerialNumber>([0-9]){11})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 4,
      odds_multiplier: 9,
      reverse: false,
    },
  },
  // S10 (DE)
  {
    pattern:
      /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>DE)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 },
  },
];

/** The provider's `checkTrackingNumber`: its check digits (server decision record 0008). */
export function checkTrackingNumber(number: string): boolean | null {
  return checkDigits(number, FORMATS);
}
