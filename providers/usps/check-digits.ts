import { checkDigits, type CheckDigitFormat } from "../../provider/api.js";

/** The formats of this carrier's numbers that carry a check digit (moved from the shared rules). */
const FORMATS: readonly CheckDigitFormat[] = [
  // USPS 20
  {
    pattern:
      /^(?<SerialNumber>(?<ServiceType>([0-9]){2})(?<ShipperId>([0-9]){9})(?<PackageId>([0-9]){8}))(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 3,
      odds_multiplier: 1,
      reverse: false,
    },
  },
  // USPS IMpb N
  {
    pattern:
      /^((?<RoutingApplicationId>420)(?<DestinationZip>([0-9]){5}(?=([0-9]){22}(?![0-9])|([0-9]){26}(?![0-9])))(?<DestinationZipPlus4>([0-9]){4}(?=([0-9]){22}(?![0-9])))?)?(?<SerialNumber>(?<ApplicationIdentifier>94)(?<ServiceType>([0-9]){3})(?=9([0-9]){8}(([0-9]){15}|([0-9]){11}|([0-9]){7})[0-9](?![0-9])|[0-8]([0-9]){5}(([0-9]){14}|([0-9]){10})[0-9](?![0-9]))(?<ShipperId>9([0-9]){8}|[0-8]([0-9]){5})(?<PackageId>([0-9]){15}|([0-9]){14}|([0-9]){11}|([0-9]){10}|([0-9]){7}))(?<CheckDigit>[0-9])$/u,
    checksum: { name: "mod10", modulo: 10, evens_multiplier: 3, odds_multiplier: 1, reverse: true },
  },
  // USPS Legacy
  {
    pattern:
      /^(?:(?<RoutingApplicationId>420)(?<DestinationZip>([0-9]){5})(?<DestinationZipPlus4>([0-9]){4})?)?(?<SerialNumber>(?<ApplicationIdentifier>91)?(?<ServiceType>([0-9]){2})(?<ShipperId>([0-9]){9})(?<PackageId>([0-9]){8}))(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 3,
      odds_multiplier: 1,
      reverse: false,
    },
    prepend: { when: /^(?!9\s*1).+/u, digits: "91" },
  },
  // USPS IMpb C
  {
    pattern:
      /^(?:(?<RoutingApplicationId>420)(?<DestinationZip>([0-9]){5})(?<DestinationZipPlus4>([0-9]){4}(?=([0-9]){22}(?![0-9])))?)?(?<SerialNumber>(?<ApplicationIdentifier>92(?=([0-9]){3}9)|93(?=([0-9]){3}[0-8])|95)(?<ServiceType>([0-9]){3})(?=9([0-9]){8}(([0-9]){11}|([0-9]){7})[0-9](?![0-9])|[0-8]([0-9]){5}(([0-9]){14}|([0-9]){10})[0-9](?![0-9]))(?<ShipperId>9([0-9]){8}|[0-8]([0-9]){5})(?<PackageId>([0-9]){14}|([0-9]){11}|([0-9]){10}|([0-9]){7}))(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 3,
      odds_multiplier: 1,
      reverse: false,
    },
  },
  // S10 (US)
  {
    pattern:
      /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>US)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 },
  },
];

/** The provider's `checkTrackingNumber`: its check digits (server decision record 0008). */
export function checkTrackingNumber(number: string): boolean | null {
  return checkDigits(number, FORMATS);
}
