"""Install with Python 3.9+ from the root of a trusted clone. No network or packages."""
import os
import re
import stat
import subprocess
import sys
from pathlib import Path


class Blocked(Exception):
    pass


def git(*args, optional=False):
    p = subprocess.run(
        ["git", "--no-replace-objects", *args], stdout=subprocess.PIPE,
        stdin=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        env={**os.environ, "GIT_NO_LAZY_FETCH": "1"},
    )
    if p.returncode and not (optional and p.returncode == 1):
        raise Blocked("Cannot read Git data. Fetch missing history and retry.")
    return p.stdout.decode("utf-8", "replace")


# Use a reviewed copy in Git's private directory, not code from the current branch.
LAUNCHER = r"""#!/bin/sh
set -eu
guard=$(dirname "$0")/privacy.py
mode=$(basename "$0")
if [ "$mode" = pre-push ]; then set -- "$1"; fi
if command -v py >/dev/null 2>&1 && [ "${OS:-}" = Windows_NT ]; then
    exec py -3 -I "$guard" "$mode" "$@"
fi
exec python3 -I "$guard" "$mode" "$@"
"""
HOOKS = ("pre-commit", "pre-merge-commit", "commit-msg", "pre-push")


def install():
    if git("config", "--get", "core.hooksPath", optional=True):
        raise Blocked("Custom core.hooksPath in use. Integrate the checks manually.")
    dest = Path(git("rev-parse", "--path-format=absolute", "--git-common-dir").strip()) / "hooks"
    if dest.resolve() != dest:
        raise Blocked("Refusing to install through a link.")
    dest.mkdir(exist_ok=True)
    files = {"privacy.py": Path(__file__).read_bytes(), **{h: LAUNCHER.encode() for h in HOOKS}}
    for name, data in files.items():
        path = dest / name
        if path.is_symlink() or (path.exists() and (not path.is_file() or path.read_bytes() != data)):
            raise Blocked("A hook or guard already exists. Review it and integrate manually.")
    for name, data in files.items():
        path = dest / name
        if not path.exists():
            with path.open("xb") as f:
                f.write(data)
        if name in HOOKS:
            path.chmod(path.stat().st_mode | stat.S_IXUSR)
    print("Privacy checks installed in this clone (all linked worktrees).")


PUBLIC = re.compile(r"(?:[\w.+-]+(?:\[bot\])?@users\.noreply\.github\.com|noreply@github\.com)", re.I)
HOME = re.compile(r"(?:[a-z]:[/\\]+users|(?<![\w./-])/(?:(?-i:Users|home)|mnt/[a-z]/users))[/\\]+[\w.-]+", re.I)
MAIL = re.compile(r"[\w.%+-]@(?:gmail|googlemail|outlook|hotmail|live|msn|yahoo|icloud|me|aol|"
                  r"protonmail|proton|gmx|orange|free|wanadoo|yandex|mail)\."
                  r"(?!(?:test|invalid|example|localhost)\b)[a-z]{2,}\b", re.I)
OID = re.compile("[0-9a-f]{40}(?:[0-9a-f]{24})?")


def local_patterns():
    # Keep private identifiers out of the public rules and diagnostics.
    email, name = (git("config", "--global", "--includes", "--get", "user." + field,
                       optional=True).strip() for field in ("email", "name"))
    if email and not PUBLIC.fullmatch(email):
        yield re.compile(re.escape(email), re.I)
        if name:
            yield re.compile(r"(?<!\w)" + re.escape(name) + r"(?!\w)", re.I)
    login = os.environ.get("USERNAME") or os.environ.get("USER", "")
    if len(login) >= 4 and login.lower() not in {
        "admin", "administrator", "build", "default", "developer", "guest", "owner",
        "public", "root", "runner", "test", "user", "username",
    }:
        yield re.compile(r"(?<![\w-])" + re.escape(login) + r"(?![\w-])", re.I)


def check(text, source):
    if any(pattern.search(text) for pattern in patterns):
        raise Blocked("Possible personal contact, name, login or home path in " + source +
                      ". Use a public alias, synthetic data and relative paths.")


def identity(value):
    m = re.fullmatch(r"(.+) <([^<>\s]+)> \d+ [+-]\d{4}", value)
    if not m or not PUBLIC.fullmatch(m[2]):
        raise Blocked("Use a public alias and GitHub noreply address for author, committer and tagger.")
    handle = m[2].split("@")[0].split("+")[-1]
    if m[1].casefold() != handle.casefold():
        check(m[1], "Git identity")


def changes(*revisions):
    args = (*revisions, "--no-color", "--no-ext-diff", "--no-textconv", "--no-renames")
    check(git(*args, "--name-only", "-z", "--diff-filter=ACMT", "--"), "changed paths")
    hunk = False
    for line in git(*args, "-p", "-U0", "--").split("\n"):
        if line.startswith("diff --git "):
            hunk = False
        elif line.startswith("@@"):
            hunk = True
        elif hunk and line.startswith("+"):
            check(line[1:], "added lines")


def inspect(kind, oid):
    header, sep, body = git("cat-file", kind, oid).partition("\n\n")
    if not sep:
        raise Blocked("Incomplete Git object.")
    fields = header.split("\n")

    def get(key):
        value, = (line[len(key):] for line in fields if line.startswith(key))
        return value

    check(body, kind + " message")
    if kind == "tag":
        identity(get("tagger "))
        check(get("tag "), "tag name")
        return get("object ")
    identity(get("author "))
    identity(get("committer "))
    parent = next((line[7:] for line in fields if line.startswith("parent ")), None)
    if parent:
        changes("diff", parent, oid)
    else:
        changes("diff-tree", "-r", "--root", "--no-commit-id", oid)


def push(remote):
    seen = set()
    for line in sys.stdin:
        _, tip, target, old = line.split()
        if not OID.fullmatch(tip) or not OID.fullmatch(old):
            raise Blocked("Malformed push input.")
        if not tip.strip("0"):
            continue  # deletion
        check(target, "destination ref")
        while git("cat-file", "-t", tip).strip() == "tag":
            tip = inspect("tag", tip)
            if not OID.fullmatch(tip):
                raise Blocked("Malformed tag.")
        if git("cat-file", "-t", tip).strip() != "commit":
            raise Blocked("Expected a commit or a tag pointing to one.")
        # Existing refs supply the exact old tip. For new refs, exclude only
        # this remote's known history, not every local branch.
        exclude = ("^" + old,) if old.strip("0") else ("--not", "--remotes=" + remote)
        for oid in git("rev-list", tip, *exclude, "--").splitlines():
            if oid not in seen:
                inspect("commit", oid)
                seen.add(oid)


if __name__ == "__main__":
    try:
        mode, *args = sys.argv[1:]
        if mode == "install":
            install()
        else:
            patterns = (HOME, MAIL, *local_patterns())
            if mode in ("pre-commit", "pre-merge-commit"):
                for who in ("AUTHOR", "COMMITTER"):
                    identity(git("var", "GIT_" + who + "_IDENT").rstrip())
                changes("diff", "--cached")
            elif mode == "commit-msg":
                check(Path(args[0]).read_text(encoding="utf-8", errors="replace"), "commit message")
            elif mode == "pre-push":
                push(args[0])
            else:
                raise Blocked("Unknown operation. See CONTRIBUTING.md.")
    except Blocked as error:
        sys.exit("Privacy: " + str(error))
    except Exception:
        sys.exit("Privacy: cannot verify Git data. Check hook installation and fetch history.")
