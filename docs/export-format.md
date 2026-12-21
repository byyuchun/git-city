# Export format

The `git-city` CLI writes a UTF-8 JSON document with `format: "git-city"` and `version: 1`. The viewer validates this header before replaying a file.

```json
{
  "format": "git-city",
  "version": 1,
  "repository": { "name": "owner/repository" },
  "generatedAt": "2026-12-21T12:00:00Z",
  "commits": [
    {
      "sha": "full git commit id",
      "short": "7-char id",
      "author": { "id": "stable contributor id", "name": "Contributor" },
      "timestamp": "2026-12-20T12:00:00Z",
      "message": "add the first block",
      "reset": true,
      "changes": [
        { "path": "src/app.py", "lines": 84, "language": "Python", "binary": false }
      ]
    }
  ]
}
```

Commits are ordered oldest to newest along the first-parent chain of `HEAD`. The first event is a reset point containing every tracked file at the beginning of the selected range. Later events contain only paths changed by that commit. A deletion is represented by `{ "path": "...", "deleted": true }`.

The exporter keeps file paths, line counts, language labels, commit IDs, timestamps, messages, and contributor display names. It never includes file contents or raw author email addresses. Contributor IDs are deterministic hashes of Git author email addresses, allowing distinct people with the same display name to get separate lights.

Line counts use Python's `splitlines()` behavior. Files containing a NUL byte or larger than 2 MB are marked as binary with zero lines; the viewer does not render them as buildings. Language labels are inferred from common extensions, with `Other` as the fallback.

By default, the CLI includes the latest 120 first-parent commits. When a limit is applied, the earliest included commit becomes the full reset snapshot, so the viewer does not depend on history outside the export.
