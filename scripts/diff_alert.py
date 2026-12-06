"""Compare the new snapshot with the previous commit's snapshot and write a
GitHub Actions step summary listing any new property IDs per source."""
import json
import os
import sys
from pathlib import Path

NEW_PATH = Path("public/data/snapshot.json")
PREV_PATH = Path("/tmp/prev_snapshot.json")
SUMMARY_PATH = os.environ.get("GITHUB_STEP_SUMMARY", "/tmp/step_summary.md")


def load(path: Path) -> dict | None:
    try:
        text = path.read_text()
        return json.loads(text)
    except (FileNotFoundError, json.JSONDecodeError):
        return None


def ids_from_source(source: dict) -> dict[str, dict]:
    """Return a mapping of property id -> row for a single source."""
    return {row["id"]: row for row in source.get("rows", []) if "id" in row}


def main() -> None:
    new_snap = load(NEW_PATH)
    prev_snap = load(PREV_PATH)

    lines: list[str] = ["# New-lead diff\n"]

    if new_snap is None:
        lines.append("Could not read new snapshot.\n")
        write_summary(lines)
        return

    if prev_snap is None:
        lines.append("No previous snapshot to compare.\n")
        write_summary(lines)
        return

    new_sources = new_snap.get("sources", {})
    prev_sources = prev_snap.get("sources", {})

    any_new = False

    for key, source in new_sources.items():
        name = source.get("name", key)
        new_ids = ids_from_source(source)
        prev_ids = ids_from_source(prev_sources.get(key, {}))

        added = {pid: row for pid, row in new_ids.items() if pid not in prev_ids}

        lines.append(f"\n## {name}\n")
        if added:
            any_new = True
            for row in added.values():
                address = row.get("address", row.get("id", "unknown"))
                route = row.get("route", "—")
                lines.append(f"- {address} · {route}\n")
        else:
            lines.append("_No new properties._\n")

    if not any_new:
        # Replace per-source content with the global message
        lines = ["# New-lead diff\n\nNo new properties today.\n"]

    write_summary(lines)


def write_summary(lines: list[str]) -> None:
    with open(SUMMARY_PATH, "a", encoding="utf-8") as fh:
        fh.writelines(lines)


if __name__ == "__main__":
    main()
