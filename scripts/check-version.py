#!/usr/bin/env python3
"""Check Daily Tracker release metadata against the Service Worker version."""
from pathlib import Path
import json
import re
import sys

ROOT = Path(__file__).resolve().parents[1]

def fail(message):
    print(f"FAIL: {message}")
    raise SystemExit(1)

for rel in ("VERSION.json", "sw.js", "CHANGELOG.md"):
    if not (ROOT / rel).is_file():
        fail(f"Required file missing: {rel}")

try:
    metadata = json.loads((ROOT / "VERSION.json").read_text(encoding="utf-8"))
except Exception as exc:
    fail(f"VERSION.json is invalid JSON: {exc}")

version = metadata.get("version")
if not isinstance(version, str) or not re.fullmatch(r"\d+\.\d+\.\d+", version):
    fail("VERSION.json version must use MAJOR.MINOR.PATCH")

sw = (ROOT / "sw.js").read_text(encoding="utf-8")
if not re.search(rf'const\s+APP_VERSION\s*=\s*["\']{re.escape(version)}["\']\s*;', sw):
    fail(f"sw.js APP_VERSION does not match {version}")
if not re.search(r'const\s+CACHE_NAME\s*=\s*`daily-tracker-v\$\{APP_VERSION\}`\s*;', sw):
    fail("sw.js CACHE_NAME must be derived from APP_VERSION")

changelog = (ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
if not re.search(rf"^## \[{re.escape(version)}\]\s+-\s+\d{{4}}-\d{{2}}-\d{{2}}$", changelog, re.M):
    fail(f"CHANGELOG.md has no release heading for {version}")


html = (ROOT / "index.html").read_text(encoding="utf-8")
app = (ROOT / "app.js").read_text(encoding="utf-8")
if f"app.js?v={version}" not in html:
    fail(f"index.html app.js cache-busting version does not match {version}")
if f"sw.js?v={version}" not in app:
    fail(f"app.js Service Worker URL version does not match {version}")
if r"\\n<meta name=" in html:
    fail("index.html contains a literal \\n sequence before a meta tag")

schema = metadata.get("schemaVersion")
if not isinstance(schema, int) or schema < 1:
    fail("VERSION.json schemaVersion must be a positive integer")

print(f"OK: Daily Tracker {version}; IndexedDB schemaVersion {schema}")
