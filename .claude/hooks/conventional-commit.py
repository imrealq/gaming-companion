#!/usr/bin/env python3
"""PreToolUse (Bash) hook: enforce Conventional Commits 1.0.0 on `git commit`.

Also rejects Claude attribution lines. Human Co-authored-by trailers are fine.
Messages it cannot read (`-m "$MSG"`, an editor, --no-edit) are let through.
"""
import json
import os
import re
import shlex
import sys

TYPES = "feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert"
SUBJECT = re.compile(rf"^({TYPES})(\([^()\s]+\))?!?: \S.*$")
ATTRIBUTION = re.compile(
    r"co-authored-by\s*[:=][^\n]*(claude|anthropic)|generated with \[?claude",
    re.IGNORECASE,
)
BREAKING = re.compile(r"^breaking[ -]change:", re.IGNORECASE | re.MULTILINE)
HEREDOC = re.compile(r"<<-?\s*['\"]?(\w+)['\"]?[^\n]*\n(.*?)\n\s*\1\b", re.DOTALL)
STDIN_MESSAGE = re.compile(r"\$\(\s*cat\s+<<|(-F\s*|--file[= ])-(\s|$)")
OPERATORS = set(";&|()<>")


def commit_args(command):
    """Return the argument list of each `git commit` in a shell command."""
    lexer = shlex.shlex(command, posix=True, punctuation_chars=";&|()<>")
    lexer.whitespace_split = True
    lexer.commenters = ""
    tokens = list(lexer)

    found = []
    for i, token in enumerate(tokens):
        if token != "git":
            continue
        j = i + 1
        while j < len(tokens) and tokens[j].startswith("-"):
            j += 2 if tokens[j] in ("-C", "-c") else 1
        if j >= len(tokens) or tokens[j] != "commit":
            continue
        args = []
        for token in tokens[j + 1 :]:
            if set(token) <= OPERATORS:
                break
            args.append(token)
        found.append(args)
    return found


def message_from_args(args, cwd):
    """Return the message given by -m/-F, or None if there is none to read."""
    parts = []
    i = 0
    while i < len(args):
        arg = args[i]
        i += 1
        value = None
        if arg in ("--message", "--file"):
            kind, value = arg, args[i] if i < len(args) else None
            i += 1
        elif arg.startswith(("--message=", "--file=")):
            kind, value = arg.split("=", 1)
        elif re.fullmatch(r"-[a-zA-Z]*[mF].*", arg) and not arg.startswith("--"):
            match = re.fullmatch(r"-([a-zA-Z]*?)([mF])(.*)", arg, re.DOTALL)
            kind, value = "-" + match[2], match[3]
            if not value:
                value = args[i] if i < len(args) else None
                i += 1
        else:
            continue

        if value is None:
            continue
        if kind in ("-m", "--message"):
            parts.append(value)
        elif value != "-":
            try:
                with open(os.path.join(cwd, value), encoding="utf-8") as f:
                    parts.append(f.read())
            except OSError:
                pass
    return "\n\n".join(parts) if parts else None


def problem_with(message):
    message = message.strip()
    lines = message.splitlines()
    if not lines or lines[0].startswith(("$", "fixup! ", "squash! ")):
        return None
    if not SUBJECT.match(lines[0]):
        return (
            f"subject {lines[0]!r} must look like `<type>[(scope)][!]: <description>`, "
            f"with type one of: {TYPES.replace('|', ', ')}"
        )
    if len(lines) > 1 and lines[1].strip():
        return "the body must be separated from the subject by one blank line"
    for match in BREAKING.finditer(message):
        if not match[0].startswith(("BREAKING CHANGE:", "BREAKING-CHANGE:")):
            return "the breaking change footer must be uppercase: `BREAKING CHANGE: ...`"
    return None


def deny(reason):
    json.dump(
        {
            "hookSpecificOutput": {
                "hookEventName": "PreToolUse",
                "permissionDecision": "deny",
                "permissionDecisionReason": reason,
            }
        },
        sys.stdout,
    )
    sys.exit(0)


def main():
    payload = json.load(sys.stdin)
    command = payload.get("tool_input", {}).get("command", "")
    if "commit" not in command or "git" not in command:
        return
    cwd = payload.get("cwd") or os.getcwd()

    heredoc = HEREDOC.search(command)
    # The heredoc body must go before the lexer, which cannot parse `<<` bodies.
    uses_heredoc = heredoc and STDIN_MESSAGE.search(command)
    try:
        commits = commit_args(HEREDOC.sub("", command) if uses_heredoc else command)
    except ValueError:
        commits = []

    if not commits and not re.search(r"\bgit\b.*\bcommit\b", command):
        return
    if ATTRIBUTION.search(command):
        deny("Remove the Claude attribution (Co-Authored-By / Generated with) from the commit.")

    messages = [message_from_args(args, cwd) for args in commits]
    if uses_heredoc:
        messages.append(heredoc[2])
    for message in messages:
        if message is None:
            continue
        if ATTRIBUTION.search(message):
            deny("Remove the Claude attribution (Co-Authored-By / Generated with) from the commit.")
        problem = problem_with(message)
        if problem:
            deny(f"Commit message is not Conventional Commits 1.0.0: {problem}.")


if __name__ == "__main__":
    main()
