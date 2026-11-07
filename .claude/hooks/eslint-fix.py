#!/usr/bin/env python3
"""PostToolUse hook: run eslint --fix on TypeScript files Claude writes or edits."""

import json
import subprocess
import sys
from pathlib import Path

EXTENSIONS = {".ts", ".tsx", ".mts", ".cts"}


def find_root(path):
    # Walk up from the file, not CLAUDE_PROJECT_DIR: it may be in a worktree.
    for parent in path.parents:
        if (parent / "eslint.config.ts").exists():
            return parent
    return None


def main():
    data = json.load(sys.stdin)
    file_path = data.get("tool_input", {}).get("file_path", "")
    path = Path(file_path)
    if path.suffix not in EXTENSIONS or not path.exists():
        return

    root = find_root(path)
    if root is None:
        return

    eslint = root / "node_modules" / ".bin" / "eslint"
    if not eslint.exists():
        print(f"eslint is not installed in {root}; run pnpm install.", file=sys.stderr)
        sys.exit(2)

    result = subprocess.run(
        [str(eslint), "--fix", "--max-warnings=0", str(path)],
        cwd=root,
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        # Exit 2 shows Claude the rule violations --fix could not resolve.
        print(result.stdout + result.stderr, file=sys.stderr)
        sys.exit(2)


main()
