import { z } from "zod";
import { postcodeSchema } from "../../provider/api.js";

export const API_HOST = "jouw.postnl.nl";
export const COUNTRIES = ["NL", "BE"] as const;
export type Country = (typeof COUNTRIES)[number];

export const postcode = postcodeSchema({ clean: "compact" });

/** Only tracking without an account needs these; the account knows its own parcels. */
export const configSchema = z.looseObject({
  postalCode: postcode
    .optional()
    .describe("The recipient's postcode; PostNL's tracking needs it with every tracking number.")
    .meta({ title: "Postcode" }),
  country: z.enum(COUNTRIES).optional().meta({ title: "Country" }),
});
export const secretSchema = z
  .object({ refreshToken: z.string().min(1).meta({ title: "Refresh token" }) })
  .nullable();
export type Config = z.infer<typeof configSchema>;
export type Secret = z.infer<typeof secretSchema>;
