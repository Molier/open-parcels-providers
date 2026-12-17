// Builds every provider's bundle: providers/<id>/provider.mjs, one ES module whose default export is
// the provider (decision record 0006 of the server: the official providers install as verified
// bundles). The provider API (`../../provider/api.js`) becomes the import `open-parcels/provider`
// and `zod` stays an import: the server serves both from its own copies. Everything else a
// provider imports is bundled in; Node's built-in modules stay imports.
//
// esbuild comes from a server checkout (the server's gate pins its version), so the output is the
// same on every machine with the same server lockfile.
// Usage: OPENPARCELS_SERVER_DIR=../open-parcels node tools/build-bundles.mjs [--check]
//   --check  builds into memory and fails when a committed bundle differs (tools/release.sh).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const check = process.argv.includes("--check");
const serverDir = path.resolve(process.env.OPENPARCELS_SERVER_DIR ?? "../open-parcels");
const require = createRequire(path.join(serverDir, "server", "package.json"));
const { build } = require("esbuild");
const repo = JSON.parse(readFileSync("open-parcels-repo.json", "utf8"));

/**
 * The provider API in the server, whatever the depth it is imported from, is the external import
 * `open-parcels/provider`. Names are imported by name: a server whose API lacks one refuses to load
 * the bundle instead of failing mid-run. The providers need the server they are released with.
 */
const api = {
  name: "open-parcels-provider-api",
  setup(on) {
    on.onResolve({ filter: /^(\.\.\/)+provider\/api\.js$/ }, () => ({
      path: "open-parcels/provider",
      external: true,
    }));
  },
};

/**
 * The entry: the provider is the one object `index.ts` exports. A folder whose provider is made by
 * a function (Amazon reads the shared rules lazily) exports exactly one function and no object.
 */
const entry = (folder) => `import * as module from "./${folder}/index.ts";
const values = Object.values(module);
const objects = values.filter((value) => typeof value === "object" && value !== null);
const functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || (objects.length === 0 && functions.length !== 1)) {
  throw new Error("${folder}/index.ts must export one provider");
}
export default objects.length === 1 ? objects[0] : functions[0]();
`;

const BANNER = "// Built by tools/build-bundles.mjs from this folder's sources; do not edit.";

let stale = 0;
// Declarative providers are data only (a manifest and email-rules.json): nothing to build.
const coded = repo.providers.filter((entry) => entry.kind === "code");
for (const { id, folder } of coded) {
  if (!existsSync(path.join(folder, "index.ts"))) throw new Error(`${folder} has no index.ts`);
  const result = await build({
    stdin: { contents: entry(folder), resolveDir: process.cwd(), sourcefile: `${id}.entry.ts`, loader: "ts" },
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    target: "node24",
    external: ["zod", "open-parcels/provider"],
    plugins: [api],
    banner: { js: BANNER },
    legalComments: "inline",
    charset: "utf8",
    logLevel: "warning",
  });
  const code = result.outputFiles[0].contents;
  const file = path.join(folder, "provider.mjs");
  if (check) {
    if (!existsSync(file) || Buffer.compare(readFileSync(file), Buffer.from(code)) !== 0) {
      console.error(`${file} does not match its sources`);
      stale += 1;
    }
  } else {
    writeFileSync(file, code);
  }
}
if (stale > 0) process.exit(1);
console.log(`${check ? "checked" : "built"} ${coded.length} provider bundles`);
