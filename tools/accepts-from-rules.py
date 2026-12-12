#!/usr/bin/env python3
"""Writes `tracking.accepts` into every tracking provider's manifest (server decision record 0008).

One-off migration: the formats move out of the shared rules' tracking-number data into the
providers that own them, as one `accepts` regex each. Formats with a check digit are listed
(provider, code or declarative, algorithm, pattern) for the providers' `checkTrackingNumber`.

- A carrier provider gets the formats of its carrier's `courier_codes`, and the S10 format narrowed
  to each of its `upu_countries` (the issuing country fixed, the global country lookup dropped).
- A fallback provider (lookup services, aggregators) gets one format that accepts any number.
- A provider without known formats gets an empty list: it is asked only when an email or the user
  names it.

Usage: tools/accepts-from-rules.py <open-parcels-rules>/dist/bundle.json
"""
import copy
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
bundle = json.loads(Path(sys.argv[1]).read_text())
carriers = {c["id"]: c for c in bundle["carriers"]}
by_code = {}
for source in bundle["tracking"]:
    by_code.setdefault(source["courier"]["courier_code"], []).extend(source["courier"]["tracking_numbers"])

ANY = ".*"
NONE = "^$"
NAMED = re.compile(r"\(\?<[A-Za-z]+>")


def plain(pattern):
    """The pattern over a normalised number (no spaces), its named groups made plain."""
    return NAMED.sub("(?:", pattern.replace("\\s*", ""))


def regex_of(spec):
    return spec["regex"] if isinstance(spec["regex"], str) else "".join(spec["regex"])


COUNTRY = re.compile(r"\(\?<CountryCode>\(\[A-Z\]\\s\*\)\{2\}\)")


def narrowed_s10(spec, country):
    out = copy.deepcopy(spec)
    pattern = out["regex"] if isinstance(out["regex"], str) else "".join(out["regex"])
    out["regex"], count = COUNTRY.subn(lambda _: f"(?<CountryCode>{country})", pattern)
    if count != 1:
        raise SystemExit("the S10 format changed: its CountryCode group was not found")
    out["name"] = f"S10 ({country})"
    out["id"] = f"s10_{country.lower()}"
    out.pop("additional", None)
    out.pop("glossary", None)
    out["validation"].pop("additional", None)
    tests = out["test_numbers"]
    out["test_numbers"] = {
        "valid": [n for n in tests["valid"] if n.replace(" ", "").upper().endswith(country)],
        "invalid": [n for n in tests["invalid"] if n.replace(" ", "").upper().endswith(country)],
    }
    return out


def formats_for(manifest):
    carrier = carriers.get(manifest["id"])
    if carrier is None:
        return []
    # A carrier's own id is one of its courier codes too (the rules' `byCourierCode`).
    codes = [carrier["id"], *carrier.get("courier_codes", [])]
    formats = [copy.deepcopy(f) for code in dict.fromkeys(codes) for f in by_code.get(code, [])]
    s10 = (by_code.get("s10") or [None])[0]
    if s10 is not None:
        formats += [narrowed_s10(s10, country) for country in carrier.get("upu_countries", [])]
    return formats


def tracking_for(manifest):
    """`accepts`: one regex, the formats as alternatives."""
    if manifest.get("provides", {}).get("fallback"):
        return {"accepts": ANY}
    formats = formats_for(manifest)
    if not formats:
        return {"accepts": NONE}
    return {"accepts": "^(?:" + "|".join(sorted({plain(regex_of(f)) for f in formats})) + ")$"}


def checksums_for(manifest):
    """The formats with a check digit: they belong in the provider's checkTrackingNumber."""
    return [
        (
            f["name"],
            "^" + regex_of(f).replace("\\s*", "") + "$",
            f["validation"]["checksum"],
            f["validation"].get("serial_number_format", {}).get("prepend_if"),
        )
        for f in formats_for(manifest)
        if f.get("validation", {}).get("checksum") is not None
    ]


def literal(pattern):
    return "/" + pattern.replace("/", "\\/") + "/u"


CHECK_FILE = """import {{ checkDigits, type CheckDigitFormat }} from "../../provider/api.js";

/** The formats of this carrier's numbers that carry a check digit (moved from the shared rules). */
const FORMATS: readonly CheckDigitFormat[] = [
{formats}];

/** The provider's `checkTrackingNumber`: its check digits (server decision record 0008). */
export function checkTrackingNumber(number: string): boolean | null {{
  return checkDigits(number, FORMATS);
}}
"""


def write_checks(folder, checks):
    entries = []
    for name, pattern, checksum, prepend in checks:
        extra = (
            ""
            if prepend is None
            else f"    prepend: {{ when: {literal(prepend['matches_regex'])}, digits: {json.dumps(prepend['content'])} }},\n"
        )
        entries.append(
            f"  // {name}\n  {{\n    pattern: {literal(pattern)},\n"
            f"    checksum: {json.dumps(checksum)},\n{extra}  }},\n"
        )
    (folder / "check-digits.ts").write_text(CHECK_FILE.format(formats="".join(entries)))
    index = folder / "index.ts"
    code = index.read_text()
    if "./check-digits.js" in code:
        return
    call = re.search(r"= defineCarrier[<(]", code).start()
    last_import = code.rindex("\nimport ", 0, call)
    line_end = code.index(";\n", last_import) + 2
    code = code[:line_end] + 'import { checkTrackingNumber } from "./check-digits.js";\n' + code[line_end:]
    call = re.search(r"= defineCarrier[<(]", code).start()
    id_line = code.index("\n  id: ", call)
    id_end = code.index("\n", id_line + 1)
    code = code[: id_end + 1] + "  checkTrackingNumber,\n" + code[id_end + 1 :]
    index.write_text(code)


changed = 0
for path in sorted((ROOT / "providers").glob("*/open-parcels-provider.json")):
    manifest = json.loads(path.read_text())
    if "tracking" not in manifest.get("provides", {}).get("connections", []):
        continue
    manifest["tracking"] = tracking_for(manifest)
    if not manifest.get("provides", {}).get("fallback"):
        checks = checksums_for(manifest)
        if checks and not (path.parent / "index.ts").exists():
            raise SystemExit(f"{manifest['id']} has check digits but no code")
        if checks:
            write_checks(path.parent, checks)
    path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")
    changed += 1
print(f"wrote tracking.accepts into {changed} manifests")
