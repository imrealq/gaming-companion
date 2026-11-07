#!/usr/bin/env python3
"""PreToolUse hook: block any `git push` that would update the main branch."""

import json
import re
import shlex
import subprocess
import sys

PROTECTED = "main"


def current_branch(cwd):
    try:
        out = subprocess.run(
            ["git", "rev-parse", "--abbrev-ref", "HEAD"],
            cwd=cwd, capture_output=True, text=True, timeout=5,
        )
        return out.stdout.strip()
    except Exception:
        return ""


def pushes_main(args, branch):
    """args: tokens after `push`. Returns True if this push targets main."""
    positional = []
    for a in args:
        if a in ("--all", "--mirror"):
            return True
        if a.startswith("-"):
            continue
        positional.append(a)
    refspecs = positional[1:]  # first positional is the remote
    if not refspecs:
        return branch == PROTECTED
    for spec in refspecs:
        dst = spec.lstrip("+").split(":")[-1]
        dst = dst.removeprefix("refs/heads/")
        if dst == PROTECTED or (dst == "HEAD" and branch == PROTECTED):
            return True
    return False


def main():
    data = json.load(sys.stdin)
    cmd = data.get("tool_input", {}).get("command", "")
    cwd = data.get("cwd") or None
    branch = current_branch(cwd)

    for part in re.split(r"&&|\|\||;|\||\n", cmd):
        try:
            tokens = shlex.split(part)
        except ValueError:
            tokens = part.split()
        if "git" not in tokens or "push" not in tokens:
            continue
        args = tokens[tokens.index("push") + 1:]
        if pushes_main(args, branch):
            print(json.dumps({
                "hookSpecificOutput": {
                    "hookEventName": "PreToolUse",
                    "permissionDecision": "deny",
                    "permissionDecisionReason":
                        "Pushing to main is blocked by project hook. "
                        "Push a feature branch and open a PR instead.",
                }
            }))
            return


main()
