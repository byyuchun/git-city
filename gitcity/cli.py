from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .export import ExportError, export_repository


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="git-city", description="Export Git history for the git-city viewer.")
    commands = parser.add_subparsers(dest="command", required=True)
    export = commands.add_parser("export", help="export a repository's first-parent history as JSON")
    export.add_argument("repository", type=Path, help="path to a Git repository")
    export.add_argument("--output", "-o", type=Path, required=True, help="output JSON file")
    export.add_argument("--name", help="display name (defaults to the repository directory name)")
    export.add_argument("--max-commits", type=int, default=120, help="number of latest first-parent commits to include (default: 120)")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        payload = export_repository(args.repository, name=args.name, max_commits=args.max_commits)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(payload, ensure_ascii=True, indent=2) + "\n", encoding="utf-8")
    except (ExportError, OSError, ValueError) as error:
        print(f"git-city: {error}", file=sys.stderr)
        return 2

    files = sum(len(commit["changes"]) for commit in payload["commits"])
    print(f"Exported {len(payload['commits'])} commits ({files} file changes) to {args.output}")
    return 0
