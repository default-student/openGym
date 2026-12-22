#!/usr/bin/env python3
"""Resolve whether the fork APK workflow needs a build or upstream merge."""
import json
import os
import re
import subprocess
import sys
import base64
from pathlib import Path

SEMVER = re.compile(r"^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$")


def version_key(value):
    match = SEMVER.fullmatch(value)
    if not match:
        raise ValueError(f"Unsupported semantic version: {value}")
    major, minor, patch, prerelease = match.groups()
    # Stable is greater than every prerelease with the same numeric tuple.
    identifiers = () if prerelease is None else tuple(
        (0, int(part)) if part.isdigit() else (1, part) for part in prerelease.split("."))
    return (int(major), int(minor), int(patch), 1 if prerelease is None else 0, identifiers)


def fork_revision(local_version, config):
    """The fork's own release number on top of `local_version`, 0 for a plain upstream version.

    `config` is scripts/fork-release.json: {"base": "1.4.7", "rev": 1}. The counter only counts
    for the upstream version it names, so it falls back to 0 by itself once a newer upstream
    version is merged.
    """
    if not isinstance(config, dict) or config.get("base") != local_version:
        return 0
    rev = config.get("rev", 0)
    if isinstance(rev, bool) or not isinstance(rev, int) or rev < 0:
        raise ValueError(f"fork-release.json: rev must be a whole number from 0, got {rev!r}")
    return rev


def release_version(version, rev):
    """1.4.7 for the upstream version itself, 1.4.7.1 for the fork's first release on top."""
    return f"{version}.{rev}" if rev else version


def resolve(local_version, releases, target_version, fork_release, upstream_sha="", rev=0):
    stable = []
    for release in releases:
        tag = release.get("tag_name", "")
        match = SEMVER.fullmatch(tag)
        if match and match.group(4) is None and not release.get("draft") and not release.get("prerelease"):
            stable.append((version_key(tag), release))
    if not stable:
        raise ValueError("Upstream has no stable semantic-version release")
    upstream = max(stable, key=lambda item: item[0])[1]
    merge_tag = upstream["tag_name"] if version_key(target_version) > version_key(local_version) else ""
    has_apk = any(asset.get("name", "").lower().endswith(".apk") for asset in (fork_release or {}).get("assets", []))
    # A version that is merged first starts without fork releases of its own.
    rev = 0 if merge_tag else rev
    return {"build": "false" if has_apk else "true", "merge_tag": merge_tag,
            "version": target_version, "release_version": release_version(target_version, rev),
            "source_sha": os.environ.get("GITHUB_SHA", ""),
            "upstream_sha": upstream_sha if merge_tag else ""}


def api_json(endpoint, paginate=False):
    args = ["gh", "api"] + (["--paginate", "--jq", ".[] | @json"] if paginate else []) + [endpoint]
    result = subprocess.run(args, check=True, text=True, capture_output=True)
    return [[json.loads(line) for line in result.stdout.splitlines()]] if paginate else json.loads(result.stdout)


def main():
    if len(sys.argv) > 1 and sys.argv[1] == "resolve":
        local_version = json.loads(Path("frontend/package.json").read_text())["version"]
        pages = api_json("repos/DuarteSantos8/openGym/releases?per_page=100", paginate=True)
        upstream = [release for page in pages for release in page]
        stable = [r for r in upstream if SEMVER.fullmatch(r.get("tag_name", ""))
                  and not SEMVER.fullmatch(r["tag_name"]).group(4) and not r.get("prerelease") and not r.get("draft")]
        if not stable:
            raise ValueError("Upstream has no stable semantic-version release")
        upstream_tag = max(stable, key=lambda release: version_key(release["tag_name"]))["tag_name"]
        package = api_json(f"repos/DuarteSantos8/openGym/contents/frontend/package.json?ref={upstream_tag}")
        upstream_version = json.loads(base64.b64decode(package["content"]).decode())["version"]
        target_version = max((local_version, upstream_version), key=version_key)
        upstream_sha = ""
        if version_key(target_version) > version_key(local_version):
            fetch_ref = "refs/remotes/upstream/fork-apk-release"
            subprocess.run(["git", "fetch", "upstream", f"+refs/tags/{upstream_tag}:{fetch_ref}"], check=True)
            upstream_sha = subprocess.run(["git", "rev-parse", f"{fetch_ref}^{{commit}}"], check=True, text=True, capture_output=True).stdout.strip()
            immutable_package = subprocess.run(["git", "show", f"{upstream_sha}:frontend/package.json"], check=True, text=True, capture_output=True).stdout
            if json.loads(immutable_package)["version"] != upstream_version:
                raise ValueError("Fetched upstream release tag does not match the API package version")
        merging = version_key(target_version) > version_key(local_version)
        config_path = Path("scripts/fork-release.json")
        config = json.loads(config_path.read_text()) if config_path.exists() else None
        rev = 0 if merging else fork_revision(local_version, config)
        tag = "v" + release_version(target_version, rev)
        fork_release = None
        try:
            fork_release = api_json(f"repos/{os.environ['GITHUB_REPOSITORY']}/releases/tags/{tag}")
        except subprocess.CalledProcessError as error:
            if "HTTP 404" not in error.stderr:
                raise
        result = resolve(local_version, upstream, target_version, fork_release, upstream_sha, rev)
        result["source_sha"] = subprocess.run(["git", "rev-parse", "HEAD"], check=True, text=True, capture_output=True).stdout.strip()
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
            for key, value in result.items():
                output.write(f"{key}={value}\n")
        print(f"Upstream latest stable: {upstream_tag}; package: v{target_version}; local: v{local_version}; release: v{result['release_version']}; build: {result['build']}")
        return
    raise SystemExit("Usage: fork-apk-release.py resolve")


if __name__ == "__main__":
    main()
