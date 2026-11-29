#!/usr/bin/env python3

from pathlib import Path
from datetime import datetime
import hashlib
import json
import os
import re
import sys
import tempfile


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def timestamp(value):
    dt = datetime.fromisoformat(
        value.replace("Z", "+00:00")
    )

    require(
        dt.tzinfo is not None
        and dt.utcoffset().total_seconds() == 0,
        "Timestamp must use UTC"
    )

    return dt


def integer(value):
    return type(value) is int and value >= 0


def validate(snapshot):
    require(
        snapshot.get("schema_version") == 1,
        "Unsupported schema"
    )

    require(
        snapshot.get("source") == "github-releases",
        "Invalid source"
    )

    timestamp(snapshot["collected_at"])

    assets = snapshot["assets"]

    require(
        isinstance(assets, list),
        "Invalid asset list"
    )

    seen = set()
    versions = set()
    total = 0

    for asset in assets:
        aid = asset["asset_id"]
        count = asset["downloads"]
        pid = asset["package"]
        version = asset["version"]

        require(
            integer(aid) and aid > 0,
            "Invalid asset ID"
        )

        require(
            integer(count),
            "Invalid download count"
        )

        require(
            isinstance(pid, str)
            and re.fullmatch(
                r"[a-z0-9][a-z0-9.+-]+", pid
            ),
            "Invalid package ID"
        )

        require(
            isinstance(version, str) and version,
            "Invalid version"
        )

        require(
            isinstance(asset["name"], str),
            "Invalid application name"
        )

        require(
            aid not in seen,
            "Duplicate asset ID"
        )

        key = (pid, version)

        require(
            key not in versions,
            "Duplicate package version"
        )

        seen.add(aid)
        versions.add(key)

        total += count

    require(
        integer(snapshot["total_downloads"])
        and total == snapshot["total_downloads"],
        "Total download count mismatch"
    )

    return snapshot


def build(storage):
    storage = Path(storage).resolve()
    history = storage / "history"

    require(
        history.is_dir(),
        "History directory missing"
    )

    files = sorted(history.glob("*.json"))

    require(files, "No history files")

    snapshots = []
    unique = {}
    counters = {}
    identities = {}

    original_bytes = 0
    duplicates = 0
    incomplete = 0

    for file in files:
        require(
            not file.is_symlink(),
            "Unexpected symlink"
        )

        require(
            re.fullmatch(
                r"\d{8}T\d{6}-\d+Z\.json",
                file.name
            ),
            "Invalid history filename"
        )

        raw = file.read_bytes()
        original_bytes += len(raw)

        snapshot = validate(json.loads(raw))
        dt = timestamp(snapshot["collected_at"])

        if dt in unique:
            require(
                unique[dt] == snapshot,
                "Conflicting historical snapshots"
            )

            duplicates += 1
            continue

        unique[dt] = snapshot
        snapshots.append(snapshot)

    snapshots.sort(
        key=lambda s: timestamp(s["collected_at"])
    )

    for snapshot in snapshots:
        if (
            snapshot.get("complete") is False
            or snapshot.get("pending")
        ):
            incomplete += 1

        for asset in snapshot["assets"]:
            aid = asset["asset_id"]
            count = asset["downloads"]

            identity = (
                asset["package"],
                asset["version"],
                asset.get("sha256")
            )

            if aid in identities:
                require(
                    identities[aid] == identity,
                    "Asset identity changed"
                )

            identities[aid] = identity

            if aid in counters:
                require(
                    count >= counters[aid],
                    "Download counter decreased"
                )

            counters[aid] = count

    latest = validate(
        json.loads(
            (storage / "latest.json").read_text(
                encoding="utf-8"
            )
        )
    )

    require(
        latest == snapshots[-1],
        "Latest snapshot does not match history"
    )

    bundle = {
        "schema_version": 1,
        "source": "github-releases",
        "latest": latest,
        "history": snapshots
    }

    encoded = (
        json.dumps(
            bundle,
            ensure_ascii=False,
            separators=(",", ":")
        ) + "\n"
    ).encode("utf-8")

    target = storage / "history.json"

    fd, temporary = tempfile.mkstemp(
        prefix=".history-",
        suffix=".tmp",
        dir=storage
    )

    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(encoded)

        os.chmod(temporary, 0o644)
        os.replace(temporary, target)

    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)

    require(
        json.loads(target.read_bytes()) == bundle,
        "Compact history verification failed"
    )

    print("SOURCE FILES:", len(files))
    print("UNIQUE SNAPSHOTS:", len(snapshots))
    print("DUPLICATES:", duplicates)
    print("INCOMPLETE SNAPSHOTS:", incomplete)
    print("TOTAL DOWNLOADS:", latest["total_downloads"])
    print("FIRST:", snapshots[0]["collected_at"])
    print("LATEST:", latest["collected_at"])
    print("ORIGINAL BYTES:", original_bytes)
    print("COMPACT BYTES:", len(encoded))
    print("SHA256:", hashlib.sha256(encoded).hexdigest())
    print("HISTORY INTEGRITY: OK")
    print("COMPACT HISTORY: OK")

    return bundle


if __name__ == "__main__":
    require(
        len(sys.argv) == 2,
        "Usage: compact-history.py STORAGE"
    )

    build(sys.argv[1])
