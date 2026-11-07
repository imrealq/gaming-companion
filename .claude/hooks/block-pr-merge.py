#!/usr/bin/env python3
"""PreToolUse hook: block merging pull requests; PRs must wait for human review."""

import json
import re
import shlex
import sys


def merges_pr(tokens):
    if "gh" in tokens:
        rest = tokens[tokens.index("gh") + 1:]
        if rest[:2] == ["pr", "merge"]:
            return True
        # gh api .../pulls/N/merge
        if rest[:1] == ["api"] and any(re.search(r"pulls/\d+/merge", t) for t in rest):
            return True
    return False


def main():
    data = json.load(sys.stdin)
    cmd = data.get("tool_input", {}).get("command", "")

    for part in re.split(r"&&|\|\||;|\||\n", cmd):
        try:
            tokens = shlex.split(part)
        except ValueError:
            tokens = part.split()
        if merges_pr(tokens):
            print(json.dumps({
                "hookSpecificOutput": {
                    "hookEventName": "PreToolUse",
                    "permissionDecision": "deny",
                    "permissionDecisionReason":
                        "Merging pull requests is blocked by project hook. "
                        "Only create the PR; a human reviewer merges it.",
                }
            }))
            return


main()
