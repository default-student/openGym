# scripts/

Build and release helpers. Each script explains itself at the top; this page says which one you
want. Run them from the repository root with Node 22 unless noted.

## Run by CI (keep them working)

| Script | What it does |
|---|---|
| `build-api-docs.mjs` | `website/api.html` from `api/openapi.yaml`. `--check` fails when it is stale |
| `build-coach-assets.mjs` | `api/coach/core/library-data.js` and `prompts.js`, the Coach's copy of the catalogue and its prompts. `--check` in CI |
| `build-coach-library.mjs` | Old name of the one above, only forwards to it |
| `catalogue/validate.mjs` | Checks every entry in `catalogue/` (fields, words, ids) |
| `catalogue/build.mjs` | Builds the app's exercise files from `catalogue/`. `--check` fails when they are out of date |
| `catalogue/check-media.mjs` | Fails on any media file over 180 px (the licence) or in a format the app can't show |
| `catalogue/stage-media.mjs` | Copies the stills and animations next to a built app (`npm run build:mobile`, the demo) |
| `android/check-fdroid.sh` | The F-Droid build has nothing from Google Play services, Firebase or ML Kit (classpath, manifest, plugin list) |
| `ci/fork-mr-pipelines.py` | GitLab mirror only: starts pipelines for merge requests from forks |
| `fork-apk-release.py` | Resolves the latest stable upstream release and whether the fork APK workflow must merge or build |

The fork APK workflow (`.github/workflows/fork-apk-release.yml`, the fork's only workflow) runs manually or
every two days at 02:41 UTC. It only acts in `default-student/openGym` and merges the exact upstream
release commit when its frontend version is newer. The fork owns `.github/workflows/`: the merge runs
with `--no-commit` and puts that tree back to its pre-merge state, so upstream workflows never return.
It builds only for a new upstream version or a release without an APK; a version with an APK is
skipped. If a build fails, start the workflow again by hand; it reuses the release without an APK.

The fork's own changes are released under a fourth number on top of the upstream version: 1.4.7.1
is the first fork release after upstream 1.4.7. `scripts/fork-release.json` holds the counter,
`{"base": "1.4.7", "rev": 1}`. To release what is on `main`, raise `rev` (and set `base` to the
version in `frontend/package.json`) and push: that push starts the workflow, which builds the APK
and publishes it as release `v1.4.7.1`. The counter only counts for the `base` it names, so after
the next upstream merge the release is plain `v1.4.8` again and `rev` starts over at 1. The number
is stamped into the build only (app version and Android `versionName`); `package.json` and
`build.gradle` keep the upstream version in the repository and `versionCode` stays the upstream
one. The app's update check reads the fourth number (`frontend/src/lib/update.js` compareSemver),
so a phone on 1.4.7.1 is offered 1.4.7.2. A build from before that (plain 1.4.7 and older) only
sees the next upstream version and has to be updated to a fork release by hand once. Never replace
the APK of a published release. A conflict outside
`.github/workflows/` creates the branch `sync-conflict/<tag>` and fails once; later runs skip that
version with a warning until you merge by hand and delete the branch. Resolver decision tests:
`python3 scripts/test-fork-apk-release.py`.

After merging upstream by hand, reset the workflows to the fork state before committing:

```sh
git merge --no-commit --no-ff <upstream-tag>
git rm -r -q -f --cached --ignore-unmatch .github/workflows && rm -rf .github/workflows
git checkout HEAD -- .github/workflows
git commit
```

If the merge is already committed, use `HEAD^1` instead of `HEAD` and finish with `git commit --amend`.

## Used when you change something

| Script | When |
|---|---|
| `build-hevy-id-map.mjs` | Regenerates `frontend/src/lib/hevy-id-map.js` after Hevy adds templates (needs a Hevy API key) |
| `store/feature-graphic.mjs` | Renders the Google Play feature graphic (`fastlane/.../featureGraphic.png`) from `store/feature-graphic.html` and a Home screenshot of the plain build (headless Chrome, Roboto) |
| `de-name-rules.mjs` | The German exercise-name rules. `frontend/src/lib/exercise-names.test.js` holds every German name to them |
| `catalogue/migration-check.mjs` | Before a catalogue change ships: compares old and new catalogue on copies of real profiles |

Frontend-only helpers (locale checks, bundle size, the service worker stamp) live in
`frontend/scripts/`, and the API's in `api/scripts/`.

## Release machine only

These touch the licensed full-size animations, which never go into the repository or CI. They
run on the maintainer's machine against the private media archive.

| Script | What it does |
|---|---|
| `android/build-release.sh` | Builds and signs the APK and the Google Play bundle |
| `android/build-wear.sh` | Builds and signs the Wear OS watch app (AAB for Google Play, APK for sideloading) |
| `android/make-asset-packs.mjs` | Adds the Play asset packs to the Android project for one build, and removes them again |
| `ios/finish-ipa.sh` | Puts the app's animations into the unsigned IPA from CI and signs it for the App Store |
| `media/make-pack-manifests.mjs` | Plans the Apple-hosted animation packs from file names alone |
| `media/build-media.py` | Turns the Gym visual pack into the files openGym ships (ffmpeg only) |
| `media/build-app-webp.py` | The phone apps' animated WebP animations |

## Kept for the record

One-off scripts from building the v1.4.0 exercise database. Nothing calls them any more; they show
how `catalogue/` was put together.

| Script | What it did |
|---|---|
| `catalogue/import-legacy.mjs` | Wrote `catalogue/` from the exercise data up to v1.3.x |
| `catalogue/drafts-from-pack.py` | Listed the Gym visual exercises the catalogue did not have yet |
| `catalogue/import-drafts.mjs` | Folded those drafts into `catalogue/` |
| `catalogue/import-names.mjs` | Folded the name translations into `catalogue/i18n/` |
