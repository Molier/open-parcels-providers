import { checkDigits, type CheckDigitFormat } from "../../provider/api.js";

/** The formats of this carrier's numbers that carry a check digit (moved from the shared rules). */
const FORMATS: readonly CheckDigitFormat[] = [
  // FedEx Express (12)
  {
    pattern: /^(?<SerialNumber>([0-9]){11})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "sum_product_with_weightings_and_modulo",
      weightings: [3, 1, 7, 3, 1, 7, 3, 1, 7, 3, 1],
      modulo1: 11,
      modulo2: 10,
    },
  },
  // FedEx Express (34)
  {
    pattern:
      /^[0-8]([0-9]){14}(?<DestinationZip>([0-9]){5})(?<SerialNumber>([0-9]){13})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "sum_product_with_weightings_and_modulo",
      weightings: [1, 7, 3, 1, 7, 3, 1, 7, 3, 1, 7, 3, 1],
      modulo1: 11,
      modulo2: 10,
    },
  },
  // FedEx ASTRA (32)
  {
    pattern:
      /^3(?:[0-9]){5}(?:[0-9]){3}(?:[0-9]){7}(?<SerialNumber>(?:[0-9]){11})(?<CheckDigit>[0-9])(?:[0-9]){4}$/u,
    checksum: {
      name: "sum_product_with_weightings_and_modulo",
      weightings: [3, 1, 7, 3, 1, 7, 3, 1, 7, 3, 1],
      modulo1: 11,
      modulo2: 10,
    },
  },
  // FedEx Ground
  {
    pattern: /^(?<SerialNumber>([0-9]){14})(?<CheckDigit>([0-9]))$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 1,
      odds_multiplier: 3,
      reverse: false,
    },
  },
  // FedEx Ground (SSCC-18)
  {
    pattern:
      /^(?<ShippingContainerType>([0-9]){2})(?<SerialNumber>([0-9]){15})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 3,
      odds_multiplier: 1,
      reverse: false,
    },
  },
  // FedEx Ground 96 (22)
  {
    pattern:
      /^(?<ApplicationIdentifier>96)(?<SCNC>([0-9]){2})(?<ServiceType>([0-9]){3})(?<SerialNumber>(?<ShipperId>([0-9]){7})(?<PackageId>([0-9]){7}))(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 1,
      odds_multiplier: 3,
      reverse: false,
    },
  },
  // FedEx Ground GSN
  {
    pattern:
      /^(?<ApplicationIdentifier>96)(?<SCNC>([0-9]){2})([0-9]){5}(?<GSN>([0-9]){10})[0-9](?<SerialNumber>([0-9]){13})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "sum_product_with_weightings_and_modulo",
      weightings: [1, 7, 3, 1, 7, 3, 1, 7, 3, 1, 7, 3, 1],
      modulo1: 11,
      modulo2: 10,
    },
  },
];

/** The provider's `checkTrackingNumber`: its check digits (server decision record 0008). */
export function checkTrackingNumber(number: string): boolean | null {
  return checkDigits(number, FORMATS);
}
