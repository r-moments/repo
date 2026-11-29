#!/usr/bin/env python3

from pathlib import Path
from datetime import datetime, timezone
import subprocess as sp
import hashlib
import json
import sys
import os

REPO = "r-moments/repo"
FINGERPRINT = "CADB8B9D2975767240CC6158959CAA0EF0BB138F"

root = Path(sys.argv[1]).resolve()
storage = Path(sys.argv[2]).resolve()

def require(condition, message):
    if not condition:
        raise RuntimeError(message)

def run(*args):
    return sp.check_output(
        args, cwd=root, text=True
    ).strip()

def sha256(path):
    h = hashlib.sha256()

    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1048576), b""):
            h.update(chunk)

    return h.hexdigest()

print("=== STATISTICS COLLECTOR 1.0.0 ===")

require(root != storage, "Invalid storage directory")

head = run("git", "rev-parse", "HEAD")

print("=== SIGNATURE VERIFICATION ===")

status = run(
    "gpgv",
    "--status-fd", "1",
    "--keyring",
    str(root / "r-moments-repository.gpg"),
    str(root / "Release.gpg"),
    str(root / "Release")
)

fingerprints = [
    line.split()[2]
    for line in status.splitlines()
    if line.startswith("[GNUPG:] VALIDSIG ")
]

require(
    fingerprints == [FINGERPRINT],
    "Unexpected signature fingerprint"
)

release_text = (root / "Release").read_text()
section = False
verified = False

for line in release_text.splitlines():
    if line == "SHA256:":
        section = True
        continue

    if section and not line.startswith(" "):
        section = False

    if section:
        parts = line.split()

        if len(parts) == 3 and parts[2] == "Packages":
            digest, size, name = parts
            path = root / name

            require(sha256(path) == digest, "Packages hash mismatch")
            require(path.stat().st_size == int(size), "Size mismatch")

            verified = True

require(verified, "Missing Packages SHA256")

print("SIGNED PACKAGES: OK")

packages = []

for stanza in (root / "Packages").read_text().split("\n\n"):
    fields = {}

    for line in stanza.splitlines():
        if line and not line[0].isspace() and ":" in line:
            key, value = line.split(":", 1)
            fields[key] = value.strip()

    if fields.get("Package"):
        packages.append(fields)

print("=== GITHUB RELEASES ===")

releases = []
page = 1

while True:
    batch = json.loads(run(
        "gh", "api",
        f"repos/{REPO}/releases?per_page=100&page={page}"
    ))

    releases.extend(batch)

    if len(batch) < 100:
        break

    page += 1

by_tag = {r["tag_name"]: r for r in releases}

require(
    len(by_tag) == len(releases),
    "Duplicate release tags"
)

items = []
pending = []
seen = set()

for p in packages:
    package = p["Package"]
    version = p["Version"]

    tag = package + "-" + version.replace(":", "-epoch-")

    path = (root / p["Filename"]).resolve()

    require(
        path.is_relative_to(root / "debs"),
        "Invalid DEB path"
    )

    require(sha256(path) == p["SHA256"], "DEB hash mismatch")
    require(path.stat().st_size == int(p["Size"]), "DEB size mismatch")

    release = by_tag.get(tag)

    if not release or release["draft"]:
        pending.append({
            "package": package,
            "version": version,
            "reason": "Release pending"
        })
        continue

    assets = [
        a for a in release["assets"]
        if a["name"] == path.name
    ]

    require(len(assets) == 1, "Invalid release asset")

    a = assets[0]

    require(a["state"] == "uploaded", "Asset not uploaded")
    require(a["size"] == int(p["Size"]), "Asset size mismatch")
    require(a.get("digest") == "sha256:" + p["SHA256"], "Asset hash mismatch")
    require(a["id"] not in seen, "Duplicate asset ID")
    require(type(a["download_count"]) is int, "Invalid counter")
    require(a["download_count"] >= 0, "Negative counter")

    seen.add(a["id"])

    items.append({
        "package": package,
        "name": p.get("Name", package),
        "version": version,
        "tag": tag,
        "asset_id": a["id"],
        "sha256": p["SHA256"],
        "downloads": a["download_count"],
        "download_url": a["browser_download_url"]
    })

    print(package, version, a["download_count"])

now = datetime.now(timezone.utc)

snapshot = {
    "schema_version": 1,
    "source": "github-releases",
    "collected_at": now.isoformat(),
    "repository_commit": head,
    "applications": len({p["Package"] for p in packages}),
    "versions": len(packages),
    "total_downloads": sum(a["downloads"] for a in items),
    "complete": not pending,
    "pending": pending,
    "assets": items
}

history = storage / "history"
history.mkdir(parents=True, exist_ok=True)

latest = storage / "latest.json"

if latest.exists():
    previous = json.loads(latest.read_text())

    old = {
        a["asset_id"]: a["downloads"]
        for a in previous["assets"]
    }

    for a in items:
        if a["asset_id"] in old:
            require(
                a["downloads"] >= old[a["asset_id"]],
                "Counter decreased; manual review required"
            )

name = now.strftime("%Y%m%dT%H%M%S-%fZ") + ".json"

data = json.dumps(
    snapshot,
    ensure_ascii=False,
    indent=2
) + "\n"

with (history / name).open("x", encoding="utf-8") as f:
    f.write(data)

temporary = storage / "latest.json.tmp"
temporary.write_text(data, encoding="utf-8")
os.replace(temporary, latest)

print()
print("APPLICATIONS:", snapshot["applications"])
print("VERSIONS:", snapshot["versions"])
print("DOWNLOADS:", snapshot["total_downloads"])
print("PENDING:", len(pending))
print("HISTORY FILES:", len(list(history.glob("*.json"))))
print("COLLECTOR SUCCESS")
