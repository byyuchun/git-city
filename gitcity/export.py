from __future__ import annotations

import hashlib
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path


class ExportError(RuntimeError):
    """Raised when a repository cannot be exported."""


LANGUAGES = {
    ".c": "C", ".cc": "C++", ".cpp": "C++", ".cs": "C#", ".css": "CSS",
    ".dart": "Dart", ".go": "Go", ".h": "C", ".hpp": "C++", ".html": "HTML",
    ".java": "Java", ".js": "JavaScript", ".jsx": "JavaScript", ".json": "JSON",
    ".kt": "Kotlin", ".md": "Markdown", ".mjs": "JavaScript", ".php": "PHP",
    ".py": "Python", ".rb": "Ruby", ".rs": "Rust", ".scss": "CSS", ".sh": "Shell",
    ".sql": "SQL", ".swift": "Swift", ".toml": "TOML", ".ts": "TypeScript",
    ".tsx": "TypeScript", ".vue": "Vue", ".xml": "XML", ".yaml": "YAML", ".yml": "YAML",
    ".zig": "Zig",
}
SPECIAL_FILENAMES = {"Dockerfile": "Docker", "Makefile": "Make", "justfile": "Make", ".gitignore": "Git"}
MAX_TEXT_BLOB = 2_000_000


def language_for(path: str) -> str:
    name = Path(path).name
    if name in SPECIAL_FILENAMES:
        return SPECIAL_FILENAMES[name]
    return LANGUAGES.get(Path(name).suffix.lower(), "Other")


def line_count(content: bytes) -> tuple[int, bool]:
    if len(content) > MAX_TEXT_BLOB or b"\0" in content:
        return 0, True
    if not content:
        return 0, False
    return len(content.splitlines()), False


def _git(root: Path, *args: str, input_bytes: bytes | None = None) -> bytes:
    try:
        result = subprocess.run(
            ["git", "-C", str(root), *args],
            input=input_bytes,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            check=True,
        )
    except FileNotFoundError as error:
        raise ExportError("Git is required but was not found on PATH") from error
    except subprocess.CalledProcessError as error:
        detail = error.stderr.decode("utf-8", errors="replace").strip()
        raise ExportError(detail or "Git could not read this repository") from error
    return result.stdout


def _path_text(path: bytes) -> str:
    return path.decode("utf-8", errors="surrogateescape")


def _blob(root: Path, revision_path: str) -> bytes | None:
    result = subprocess.run(
        ["git", "-C", str(root), "cat-file", "blob", revision_path],
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
    )
    return result.stdout if result.returncode == 0 else None


def _file_record(path: str, content: bytes) -> dict[str, object]:
    lines, binary = line_count(content)
    return {"path": path, "lines": lines, "language": language_for(path), "binary": binary}


def _snapshot(root: Path, commit: str) -> list[dict[str, object]]:
    entries = _git(root, "ls-tree", "-rz", "--full-tree", commit).split(b"\0")
    blobs: list[tuple[str, str]] = []
    for entry in entries:
        if not entry or b"\t" not in entry:
            continue
        metadata, path = entry.split(b"\t", 1)
        parts = metadata.split()
        if len(parts) == 3 and parts[1] == b"blob":
            blobs.append((parts[2].decode("ascii"), _path_text(path)))

    if not blobs:
        return []
    request = b"".join(blob_id.encode("ascii") + b"\n" for blob_id, _ in blobs)
    response = _git(root, "cat-file", "--batch", input_bytes=request)
    cursor = 0
    records: list[dict[str, object]] = []
    for blob_id, path in blobs:
        header_end = response.find(b"\n", cursor)
        if header_end < 0:
            raise ExportError("Git returned an incomplete object batch")
        header = response[cursor:header_end].split()
        if len(header) != 3 or header[0].decode("ascii") != blob_id:
            raise ExportError("Git returned an unexpected object batch")
        size = int(header[2])
        start = header_end + 1
        content = response[start : start + size]
        if len(content) != size:
            raise ExportError("Git returned a truncated file object")
        cursor = start + size + 1
        records.append(_file_record(path, content))
    return records


def _commit_metadata(root: Path, commit: str) -> dict[str, object]:
    raw = _git(root, "show", "-s", "--format=%H%x1f%h%x1f%an%x1f%ae%x1f%at%x1f%s", commit)
    fields = raw.decode("utf-8", errors="replace").rstrip("\n").split("\x1f", 5)
    if len(fields) != 6:
        raise ExportError(f"Could not read metadata for commit {commit[:8]}")
    sha, short, author_name, author_email, epoch, message = fields
    author_name = author_name.strip() or "Unknown contributor"
    author_id = hashlib.sha256(author_email.strip().lower().encode("utf-8")).hexdigest()[:12]
    timestamp = datetime.fromtimestamp(int(epoch), tz=timezone.utc).isoformat().replace("+00:00", "Z")
    return {
        "sha": sha,
        "short": short,
        "author": {"id": author_id, "name": author_name},
        "timestamp": timestamp,
        "message": message,
    }


def _changed_paths(root: Path, commit: str, is_root: bool) -> list[str]:
    if is_root:
        output = _git(root, "diff-tree", "--root", "--no-commit-id", "-r", "--name-only", "-z", commit)
    else:
        output = _git(root, "diff-tree", "--no-commit-id", "-r", "--name-only", "-z", f"{commit}^1", commit)
    return [_path_text(path) for path in output.split(b"\0") if path]


def export_repository(repository: Path, *, name: str | None = None, max_commits: int = 120) -> dict[str, object]:
    if max_commits < 1:
        raise ValueError("--max-commits must be at least 1")
    root = repository.expanduser().resolve()
    if not root.is_dir():
        raise ExportError(f"repository directory does not exist: {root}")
    _git(root, "rev-parse", "--git-dir")
    commits = _git(root, "rev-list", "--first-parent", "--reverse", "HEAD").decode("ascii").splitlines()
    if not commits:
        raise ExportError("repository has no commits yet")
    commits = commits[-max_commits:]

    events: list[dict[str, object]] = []
    for index, commit in enumerate(commits):
        event = _commit_metadata(root, commit)
        if index == 0:
            event["reset"] = True
            event["changes"] = _snapshot(root, commit)
        else:
            changes: list[dict[str, object]] = []
            for path in _changed_paths(root, commit, False):
                content = _blob(root, f"{commit}:{path}")
                if content is None:
                    changes.append({"path": path, "deleted": True})
                else:
                    changes.append(_file_record(path, content))
            event["changes"] = changes
        events.append(event)

    return {
        "format": "git-city",
        "version": 1,
        "repository": {"name": name or root.name},
        "generatedAt": datetime.now(tz=timezone.utc).isoformat().replace("+00:00", "Z"),
        "commits": events,
    }
