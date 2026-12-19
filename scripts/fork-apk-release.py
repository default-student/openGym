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


def resolve(local_version, releases, target_version, fork_release, upstream_sha=""):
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
    return {"build": "false" if has_apk else "true", "merge_tag": merge_tag,
            "version": target_version, "source_sha": os.environ.get("GITHUB_SHA", ""),
            "upstream_sha": upstream_sha if merge_tag else ""}


SOURCE_COMMIT = re.compile(r"^Source commit: ([0-9a-f]{40})$", re.MULTILINE)
# Paths whose changes alone never justify a new APK build (workflow, docs, this pipeline).
NON_CODE_PATHS = [".", ":!.github", ":!*.md", ":!docs",
                  ":!scripts/fork-apk-release.py", ":!scripts/test-fork-apk-release.py"]


def release_source_sha(fork_release, tag):
    """Commit the existing fork APK was built from: release notes first, then the tag."""
    match = SOURCE_COMMIT.search((fork_release or {}).get("body") or "")
    if match:
        return match.group(1)
    result = subprocess.run(["git", "rev-parse", "--verify", "--quiet", f"refs/tags/{tag}^{{commit}}"],
                            text=True, capture_output=True)
    return result.stdout.strip() if result.returncode == 0 else ""


def code_changed_since(sha):
    """True when HEAD differs from sha outside workflows and docs."""
    if not sha or subprocess.run(["git", "cat-file", "-e", f"{sha}^{{commit}}"], capture_output=True).returncode:
        print(f"::warning::Release source commit {sha or '(unknown)'} not found; skipping the code-change check")
        return False
    return subprocess.run(["git", "diff", "--quiet", sha, "HEAD", "--", *NON_CODE_PATHS]).returncode != 0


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
        fork_release = None
        try:
            fork_release = api_json(f"repos/{os.environ['GITHUB_REPOSITORY']}/releases/tags/v{target_version}")
        except subprocess.CalledProcessError as error:
            if "HTTP 404" not in error.stderr:
                raise
        result = resolve(local_version, upstream, target_version, fork_release, upstream_sha)
        result["source_sha"] = subprocess.run(["git", "rev-parse", "HEAD"], check=True, text=True, capture_output=True).stdout.strip()
        if result["build"] == "false" and not result["merge_tag"]:
            release_sha = release_source_sha(fork_release, f"v{target_version}")
            if code_changed_since(release_sha):
                print(f"Code changed since the release source commit {release_sha}; rebuilding v{target_version}")
                result["build"] = "true"
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
            for key, value in result.items():
                output.write(f"{key}={value}\n")
        print(f"Upstream latest stable: {upstream_tag}; package: v{target_version}; local: v{local_version}; build: {result['build']}")
        return
    raise SystemExit("Usage: fork-apk-release.py resolve")


if __name__ == "__main__":
    main()
