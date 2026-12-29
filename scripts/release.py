#!/usr/bin/env python3
"""
Works out the next version from the commits since the last release.

Usage:
    python scripts/release.py version   # the next version, e.g. v0.8.0
    python scripts/release.py code      # its Android versionCode, e.g. 8000

A breaking change raises the first number, a "feat" the second, and anything else the third.
What a release says is written by hand in release-notes/<version>.md.
"""

import re
import subprocess
import sys


def git(*args: str) -> str:
    return subprocess.run(["git", *args], capture_output=True, text=True, check=True).stdout.strip()


def next_version(tag: str, messages: list[str]) -> tuple[int, int, int]:
    major, minor, patch = map(int, re.fullmatch(r"v(\d+)\.(\d+)\.(\d+)", tag).groups())
    if any("BREAKING CHANGE" in m or re.match(r"\w+(\(.*?\))?!:", m) for m in messages):
        return major + 1, 0, 0
    if any(re.match(r"feat(\(.*?\))?:", m) for m in messages):
        return major, minor + 1, 0
    return major, minor, patch + 1


def version_code(major: int, minor: int, patch: int) -> int:
    """Android only installs an update with a higher number, so it follows the version."""
    if minor > 999 or patch > 999:
        raise ValueError(f"{major}.{minor}.{patch} does not fit in a versionCode")
    return major * 1_000_000 + minor * 1_000 + patch


def main() -> None:
    if sys.argv[1:] not in (["version"], ["code"]):
        sys.exit(__doc__.strip())
    tag = git("describe", "--tags", "--match", "v*.*.*", "--abbrev=0")
    version = next_version(tag, git("log", f"{tag}..HEAD", "-z", "--format=%B").split("\0"))
    print("v%d.%d.%d" % version if sys.argv[1] == "version" else version_code(*version))


if __name__ == "__main__":
    main()
