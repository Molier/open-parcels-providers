Be extra careful when talking to real-world services like Amazon: conservative rate limits, generous
delays, backoff, many failsafes, and stop fast when a response looks wrong. A network error must
never trigger a new sign-in.

# open-parcels-providers: notes for agents

The official providers of open-parcels. Read the server repository's `AGENT.md`,
`docs/glossary.md`, `docs/provider-manifest-and-sandbox.md` and `docs/official-providers-repo.md`
first: the server defines the provider API, the manifest format and the gate.

## Layout and conventions

- **One folder per provider:** `providers/<id>/`, the folder name equal to the manifest's `id`.
  It holds `open-parcels-provider.json`, the code, `email-rules.ts` where the provider reads
  emails, `i18n/<lang>.json` (its own texts, keyed by the English text), the built
  `provider.mjs`, `test/` and `fixtures/<kind>/`. A folder is complete on its own.
- **Declarative providers** (`kind: "declarative"`): a shop that only reads its own emails is
  data only: `open-parcels-provider.json` (`provides.connections: []`, no hosts, secrets or
  actions, `email.from_domains` covering every sender its rules read, with a leading dot since a
  rule's domain matches its subdomains) and `email-rules.json` (the rules' email rule format, test
  vectors included), fixtures in `fixtures/email/`. No `index.ts`, no `provider.mjs`. The server
  runs the rules in the core. Never claim a relay domain (eBay member mail, Shopify,
  `allegromail.pl`) or a domain another provider reads; the server's tests check both.
- **Bundles:** `OPENPARCELS_SERVER_DIR=../open-parcels node tools/build-bundles.mjs` builds every
  code provider's `provider.mjs` (never edit one by hand); commit them with the sources. The server installs the
  bundle, its manifest and its translations, never the sources.
- **Kit functions newer than the published server** are bundled, not imported: `BACKPORTED` in
  `tools/build-bundles.mjs` lists them, and every bundle reads the server's other API names off
  the `open-parcels/provider` namespace, so a bundle loads on an older server and only a missing
  function fails where it is called. A provider needing a newer server than the one published
  says so in the release notes; drop entries from `BACKPORTED` once the providers need a server
  that has them.
- **The repo manifest lists every provider** (`open-parcels-repo.json`: `id`, `kind` (`code` or
  `declarative`), `folder`), and `themes` and `consumers` the same way. A folder not listed, or a
  listed folder missing, fails the server's test.
- **Every theme ships a preview:** `themes/<id>/preview.webp` (512×320, at most 40 KB), named
  `preview` in its manifest: the parcels page of the theme studio's fixtures (made-up data, never
  live data) in the light variant at 1600×1000, scaled down. Make it again whenever the look
  changes much.
- **Providers import only the provider API** (`src/provider/api.js` of the server). The server's
  ESLint enforces it. A helper several providers need goes into the API's `kit/`, in the server;
  a helper only one provider uses stays in its folder.
- **Every host a provider reaches is in its manifest** with the reason; requests to any other host
  are refused.
- **Tests and fixtures contain made-up values only.** Never commit real tracking numbers, order
  numbers, names, addresses, emails or coordinates. Build made-up secrets from parts.
- **Use the glossary's words** (provider, connection, parcel, tracking number, sign in, ...).
- **Don't name the projects an endpoint was learned from** in code, docs or commit messages.

## The gate

The server's gate (format, ESLint, knip, tsc, vitest, build) is this repository's gate:
`tools/gate.sh` lays the committed tree (HEAD) out into a clean copy of a server checkout at one
commit (`OPENPARCELS_SERVER_DIR`, default `../open-parcels`; `OPENPARCELS_SERVER_REF`, default its
HEAD) and runs it there. `tools/release.sh` runs it before tagging and names the server commit in
the tag. While developing, the same by hand from the server checkout:

```sh
OPENPARCELS_PROVIDERS_DIR=../open-parcels-providers npm run providers
npm run gate
```

Install the pre-commit hook once per clone: `git config core.hooksPath tools/hooks` (`tools/gate.sh`
refuses to run without it). Never bypass it with `--no-verify`.

## Releases

- **One version for the repository**, tags `vX.Y.Z`; a provider has no version of its own.
- **The signed package manifest** (`open-parcels-package.json`): every item with the SHA-256 of
  each of its files, signed with the registry key (namespace `open-parcels-package`). Before a
  release: `node tools/build-bundles.mjs`, `node tools/package-manifest.mjs X.Y.Z`, then
  `tools/sign-package <key>` (on the NAS: `~/.config/open-parcels-registry/registry-1`), commit.
  The server installs items of this repository as verified only when the signature and every hash
  match: the providers (manifest, bundle or a declarative provider's `email-rules.json`,
  translations) and the themes.
- **Every change to `main` is released**: bump with `tools/release.sh <version>`, which runs
  `tools/gate.sh`, tags the commit and builds the tarball (`git archive`, prefix
  `open-parcels-providers/`) that is attached to the GitHub release and printed with its SHA-256.
- **The server vendors no release** (its decision record 0007): servers install the official set
  from the signed releases, and the server's gate lays out the newest release tag for its tests.

## GitHub Actions

Workflows never run under this account. A workflow keeps only `workflow_dispatch` active; its
automatic triggers stay commented out with the reason written above them.
