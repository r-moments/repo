#!/usr/bin/env python3

from pathlib import Path
from datetime import datetime
import json
import sys


def require(condition, message):
    if not condition:
        raise ValueError(message)


def validate(snapshot):
    require(
        isinstance(snapshot, dict),
        "Invalid snapshot"
    )

    require(
        snapshot.get("schema_version") == 1,
        "Invalid schema"
    )

    require(
        snapshot.get("source") == "github-releases",
        "Invalid source"
    )

    require(
        snapshot.get("complete", True) is True,
        "Incomplete snapshot"
    )

    require(
        snapshot.get("pending", []) == [],
        "Pending releases"
    )

    timestamp = datetime.fromisoformat(
        snapshot["collected_at"].replace(
            "Z", "+00:00"
        )
    )

    require(
        timestamp.tzinfo is not None,
        "Missing timezone"
    )

    assets = snapshot["assets"]

    require(
        isinstance(assets, list),
        "Invalid assets"
    )

    inventory = {}
    versions = set()
    total = 0

    for asset in assets:
        aid = asset["asset_id"]
        count = asset["downloads"]

        require(
            type(aid) is int and aid > 0,
            "Invalid asset ID"
        )

        require(
            type(count) is int and count >= 0,
            "Invalid download counter"
        )

        require(
            aid not in inventory,
            "Duplicate asset ID"
        )

        package = asset["package"]
        version = asset["version"]
        digest = asset["sha256"]

        require(
            isinstance(package, str) and package,
            "Invalid package"
        )

        require(
            isinstance(version, str) and version,
            "Invalid version"
        )

        require(
            isinstance(digest, str)
            and len(digest) == 64
            and all(c in "0123456789abcdef"
                    for c in digest),
            "Invalid SHA256"
        )

        key = (package, version)

        require(
            key not in versions,
            "Duplicate package version"
        )

        versions.add(key)

        inventory[aid] = {
            "package": package,
            "version": version,
            "sha256": digest,
            "downloads": count
        }

        total += count

    require(
        type(snapshot["total_downloads"]) is int
        and total == snapshot["total_downloads"],
        "Total downloads mismatch"
    )

    return timestamp, inventory


def protect(previous, candidate):
    old_time, old_assets = validate(previous)
    new_time, new_assets = validate(candidate)

    require(
        new_time >= old_time,
        "Outdated snapshot"
    )

    if new_time == old_time:
        require(
            previous == candidate,
            "Conflicting snapshot timestamp"
        )

    for aid, old in old_assets.items():
        require(
            aid in new_assets,
            "Previously registered asset disappeared: "
            + str(aid)
        )

        new = new_assets[aid]

        for field in (
            "package", "version", "sha256"
        ):
            require(
                old[field] == new[field],
                "Asset identity changed: " + field
            )

        require(
            new["downloads"] >= old["downloads"],
            "Download counter decreased: "
            + str(aid)
        )

    require(
        candidate["total_downloads"] >=
        previous["total_downloads"],
        "Total downloads decreased"
    )

    return True


def load(path):
    return json.loads(
        Path(path).read_text(encoding="utf-8")
    )


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(
            "Usage: history-protection.py "
            "previous.json candidate.json"
        )

    try:
        protect(
            load(sys.argv[1]),
            load(sys.argv[2])
        )
    except Exception as error:
        print("HISTORY PROTECTION: REJECTED")
        print(error)
        raise SystemExit(1)

    print("HISTORY PROTECTION: OK")
