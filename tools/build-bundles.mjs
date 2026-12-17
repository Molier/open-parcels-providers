// Builds every provider's bundle: providers/<id>/provider.mjs, one ES module whose default export is
// the provider (decision record 0006 of the server: the official providers install as verified
// bundles). The provider API (`../../provider/api.js`) becomes the import `open-parcels/provider`
// (with the kit functions in BACKPORTED bundled in) and `zod` stays an import: the server serves both from its own copies. Everything else a provider
// imports is bundled in; Node's built-in modules stay imports.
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
 * Kit functions newer than the published server (`2.0.1-dev.20261209`, OP-110 … OP-114), by
 * server source file. A provider using one of them gets it bundled from the server's sources, so
 * the bundle also runs on a server whose provider API lacks it. Drop an entry once the providers
 * need a server that has the function anyway.
 */
const BACKPORTED = {
  "kit/html.ts": ["readTables"],
  "kit/merge.ts": ["mergeSnapshots"],
  "kit/oauth.ts": ["BoundSession", "bindingOf", "oauthToken"],
  "kit/time.ts": ["localDateTime", "readClock", "readDate"],
  // kit/track.ts is no longer backported: its skip-a-code policy (AU-3-1) needs the server's own
  // error classes (NetworkError, HostNotAllowedError), so trackBatches comes from the server.
  "kit/units.ts": ["weightKg"],
  "postcode.ts": ["postcodeSchema"],
};
const providerDir = path.join(serverDir, "server", "src", "provider");

/** Every name the server's provider API exports (types left out), read by building it once. */
async function apiNames() {
  const result = await build({
    entryPoints: [path.join(providerDir, "api.ts")],
    bundle: true,
    write: false,
    metafile: true,
    format: "esm",
    platform: "node",
    packages: "external",
    logLevel: "warning",
  });
  return Object.values(result.metafile.outputs)[0].exports;
}

/**
 * The API module a bundle sees. The server's names are read off the `open-parcels/provider`
 * namespace, never imported by name: a name an older server lacks is then undefined where it is
 * used instead of refusing to load the whole provider. The backported names come from the
 * server's sources; what those use of the API comes from this module again.
 */
async function apiSource() {
  const backported = new Set(Object.values(BACKPORTED).flat());
  const names = (await apiNames()).filter((name) => !backported.has(name)).sort();
  return [
    'import * as server from "open-parcels/provider";',
    ...names.map((name) => `export const ${name} = server.${name};`),
    ...Object.entries(BACKPORTED).map(
      ([file, exported]) => `export { ${exported.join(", ")} } from "open-parcels-kit:${file}";`,
    ),
  ].join("\n");
}
const API_SOURCE = await apiSource();

/**
 * The provider API in the server, whatever the depth it is imported from (see `apiSource`), and
 * the backported kit files, named by their path in the server's `src/provider` so the bundles are
 * the same wherever the server checkout lies.
 */
const api = {
  name: "open-parcels-provider-api",
  setup(on) {
    const toApi = () => ({ path: "api", namespace: "open-parcels-api" });
    on.onResolve({ filter: /^(\.\.\/)+provider\/api\.js$/ }, toApi);
    on.onLoad({ filter: /.*/, namespace: "open-parcels-api" }, () => ({
      contents: API_SOURCE,
      loader: "js",
      resolveDir: providerDir,
    }));
    on.onResolve({ filter: /^open-parcels-kit:/ }, (args) => ({
      path: args.path.slice("open-parcels-kit:".length),
      namespace: "open-parcels-kit",
    }));
    on.onLoad({ filter: /.*/, namespace: "open-parcels-kit" }, (args) => ({
      contents: readFileSync(path.join(providerDir, args.path), "utf8"),
      loader: "ts",
      resolveDir: path.dirname(path.join(providerDir, args.path)),
    }));
    // A backported file's own imports of the server's provider modules: the API module.
    on.onResolve({ filter: /^\./, namespace: "open-parcels-kit" }, toApi);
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
