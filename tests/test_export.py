from __future__ import annotations

import subprocess
import tempfile
import unittest
from pathlib import Path

from gitcity.export import ExportError, export_repository, language_for, line_count


def git(root: Path, *args: str) -> None:
    subprocess.run(["git", "-C", str(root), *args], check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)


class ExportTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name) / "sample"
        self.root.mkdir()
        git(self.root, "init", "-b", "main")
        git(self.root, "config", "user.name", "Ada Lovelace")
        git(self.root, "config", "user.email", "ada@example.test")

    def tearDown(self) -> None:
        self.temp.cleanup()

    def commit(self, message: str) -> None:
        git(self.root, "add", "-A")
        git(self.root, "commit", "-m", message)

    def test_exports_a_reset_then_file_changes_without_email(self) -> None:
        (self.root / "src").mkdir()
        (self.root / "src" / "app.py").write_text("print('one')\nprint('two')\n", encoding="utf-8")
        (self.root / "README.md").write_text("# Sample\n", encoding="utf-8")
        self.commit("first block")

        (self.root / "src" / "app.py").write_text("print('one')\nprint('two')\nprint('three')", encoding="utf-8")
        (self.root / "README.md").unlink()
        (self.root / "src" / "new.ts").write_text("export const city = true;\n", encoding="utf-8")
        self.commit("grow the block")

        result = export_repository(self.root, max_commits=10)
        self.assertEqual(result["format"], "git-city")
        self.assertEqual(result["version"], 1)
        self.assertEqual(len(result["commits"]), 2)
        first, second = result["commits"]
        self.assertTrue(first["reset"])
        self.assertEqual({entry["path"] for entry in first["changes"]}, {"README.md", "src/app.py"})
        app = next(entry for entry in second["changes"] if entry["path"] == "src/app.py")
        deleted = next(entry for entry in second["changes"] if entry["path"] == "README.md")
        self.assertEqual(app["lines"], 3)
        self.assertTrue(deleted["deleted"])
        self.assertEqual(second["author"]["name"], "Ada Lovelace")
        self.assertNotIn("email", second["author"])

    def test_limited_history_starts_with_a_complete_snapshot(self) -> None:
        (self.root / "app.js").write_text("const city = 1;\n", encoding="utf-8")
        self.commit("first block")
        (self.root / "README.md").write_text("A city.\n", encoding="utf-8")
        self.commit("add a sign")

        result = export_repository(self.root, max_commits=1)
        self.assertEqual(len(result["commits"]), 1)
        self.assertTrue(result["commits"][0]["reset"])
        self.assertEqual({entry["path"] for entry in result["commits"][0]["changes"]}, {"app.js", "README.md"})

    def test_rejects_empty_history_and_nonpositive_limit(self) -> None:
        with self.assertRaises(ExportError):
            export_repository(self.root)
        with self.assertRaises(ValueError):
            export_repository(self.root, max_commits=0)

    def test_line_count_and_language_detection(self) -> None:
        self.assertEqual(line_count(b"one\ntwo\n"), (2, False))
        self.assertEqual(line_count(b"\x00asset"), (0, True))
        self.assertEqual(language_for("src/main.PY"), "Python")
        self.assertEqual(language_for("Dockerfile"), "Docker")


if __name__ == "__main__":
    unittest.main()
