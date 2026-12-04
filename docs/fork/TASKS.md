# Task ledger

Last updated 2026-12-04. Target machine: Apple M1 Max, arm64.

## Completed

| Item | Where |
| --- | --- |
| Investigation of upstream, the archived original and the gradient-builder fork | decisions below |
| Fork, `main` mirror, `custom`, feature branches, unmodified baseline | |
| App identity, no official updates or usage ping, local macOS build | `electron/fork/identity.ts`, `scripts/fork-build-mac.sh` |
| Gradient builder | `src/lib/fork/gradient/` |
| Brand Presets, selective apply, import and export, 1440p, Rife example | `src/lib/fork/brand/` |
| Black edge detection and non-destructive correction | `src/lib/fork/edges/` |
| Menu bar, lifecycle settings, global shortcuts, appearance, Settings window | [macos-integration.md](macos-integration.md) |
| CI, upstream sync and unsigned release workflows | [upstream-sync.md](upstream-sync.md), [macos-release-signing.md](macos-release-signing.md) |
| Ad-hoc signed arm64 app and DMG | `release/<version>/` (not committed) |

## Verification results

| Check | Result |
| --- | --- |
| Unmodified baseline | 415 test files, 6055 passed, 7 skipped |
| `npx tsc --noEmit`, `npx tsc -p tsconfig.test.json --noEmit` | pass |
| `npm run lint` | 0 errors, 42 warnings |
| `npm run i18n:check` | pass |
| `npm run test` | 432 files, 6232 passed, 2 skipped |
| `scripts/fork-build-mac.sh` steps | arm64 app and DMG built; bundle id `io.github.elohimito.openscreen-custom`; signature verifies; no `app-update.yml` |
| Packaged export, Rife look, synthetic 1080p video | 2560x1440, 30 fps, H.264; side margin 3.6%; corner colors within 1 level of the gradient stops |
| Packaged export, radial three-stop gradient | renders; padding as set |
| Packaged app, driven over the DevTools protocol with a temporary profile | default preset applied to a new project; gradient editor opens with the preset's stops and angle; Brand Presets menu; live light and dark; Settings General |
| Packaged app, edge detection on synthetic video with a 2 px black right column | 2 px found beside white and beside saturated blue; source file unchanged |
| `scripts/fork/edge-probe.swift` on the target Mac | transparent corners, 8 to 10 px diagonal; no black column or row at five sizes |
| GitHub setup | done 2026-12-04: default branch `custom`, Issues on, Actions may create pull requests, only the three `fork-*` workflows active |
| Upstream sync run on GitHub | passed; no new upstream commits, so no pull request and no merge check |
| `npm run test:swift:mac` locally | not run: needs full Xcode (`no such module 'XCTest'`) |
| Fork CI on GitHub, run 47413677978 | pass: typecheck, lint, i18n and unit tests; macOS Swift tests and app build (second attempt; the first never got a runner) |

## Pending: needs a person at the Mac

- [ ] Grant Screen Recording, Accessibility and Microphone to "OpenScreen Custom".
- [ ] Record a Chrome window; check edges, cursor size, auto zoom, then preview and export.
- [ ] Add a zoom and an annotation on an edge-corrected take and compare preview with export.
- [ ] If a Chrome recording still shows a right-edge line, keep the file so it can be measured.
- [ ] The 13 menu bar, lifecycle, shortcut and appearance steps in [macos-integration.md](macos-integration.md).
- [ ] Set "Rife App Tutorials" as the default for new recordings, if wanted.
- [ ] Run the release workflow once. It has not run on GitHub.
- [ ] Optional: add the `FORK_SYNC_TOKEN` secret ([upstream-sync.md](upstream-sync.md)). Without it,
  a sync fails and opens an issue when upstream changes its workflow files.

## Known issues

- Menu bar icon hidden under the camera notch on a full menu bar (seen 2026-12-04, M1 Max:
  icon at x 881, notch 771-956). New builds ask for a spot near the right end until the user
  places it; checked with a test build (x 1342). The installed app got the same saved position
  by hand and shows it after a restart.

- Black corners are confirmed as transparent window corners. The right-edge line was not
  reproduced and its cause is unknown. Capture code is unchanged. See [capture-edges.md](capture-edges.md).
- Beside saturated content, one slightly tinted pixel column can remain after correction.
- The app is ad-hoc signed, not notarized. macOS asks for permissions again after each new build.
- macOS 26 shows content-protected windows as invisible, so upstream leaves protection off for the
  HUD: it may appear in recordings. Menu bar exclusion is not guaranteed either.
- No area recording. No quit confirmation during a take.
- Menu bar and Settings strings are English in the other 17 locales.
- Anyone who had opened the editor in an older profile keeps Light until choosing System.
- Cursor motion and cursor size were not checked on a real take (synthetic video has no cursor data).
- Global zoom animation settings do not exist upstream; presets cover auto zoom, level and follow cursor.
- The local build fetches the speech-to-text helper from upstream's CI artifacts and needs `gh`.

## Architectural decisions

| Decision | Reason |
| --- | --- |
| Extend upstream Style Presets into Brand Presets | Avoids a second preset system; old files keep loading |
| New gradient editor instead of porting the other fork's | Fits the existing CSS wallpaper string and the native compositor |
| Edge correction as per-clip crop | Cursor, zoom, annotations and export already follow crop; recordings stay untouched |
| `main` mirrors upstream, one sync PR into `custom`, manual merge | Customizations cannot be silently overwritten |
| Install channel `fork`, no publish config | The official updater cannot replace the fork |
| Padding 18 in the Rife example | The compositor's margin per side is 0.2 x padding, about 3.6% |
| Cursor size 4.5 in the Rife example | 125% of the app default of 3.6 |
