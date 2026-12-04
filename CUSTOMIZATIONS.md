# Customizations in this fork

What this fork adds to [getopenscreen/openscreen](https://github.com/getopenscreen/openscreen), and
which upstream files each addition touches. Upstream's license, attribution and copyright notices
are unchanged. Compare at any time with `git diff main..custom`.

## App identity and updates

- "OpenScreen Custom", app id `io.github.elohimito.openscreen-custom`, with its own settings,
  logs and single-instance lock, so it installs beside the official app.
- No update feed, no update checks (install channel `fork`), no usage ping.
- New: `electron/fork/identity.ts`, `electron-builder.custom.json5`, `scripts/fork-build-mac.sh`,
  `scripts/fork/after-pack.cjs`.
- Upstream files: `electron/main.ts`, `electron/install-channel.ts`, `electron/usage-ping.ts`,
  `electron/about.ts`, `scripts/build-macos-screencapturekit-helper.mjs`.

## Gradient builder

- In the background panel's Gradient tab: linear and radial, two or more stops, color picker and
  HEX, angle or center, stop positions, live preview, CSS import and copy, saved gradients with
  rename, edit, duplicate and delete.
- A gradient is stored as a CSS gradient string in the project, and painted by the same path for
  preview and export.
- New: `src/lib/fork/gradient/`, `src/components/fork/GradientEditor.*`.
- Upstream files: `src/native/sceneDescription.ts`, `src/components/ai-edition/RightPanes.tsx`,
  locale `settings.json` files.

## Brand Presets

- Upstream's Style Presets, extended with an optional versioned `brand` section: composition,
  cursor and zoom, webcam, export, capture and crop. Old preset files still load.
- Create from the current project or from scratch, rename, edit, duplicate, update, delete,
  default for new recordings, import and export, thumbnails, apply everything or one group.
- Applying writes settings only. It never touches clips, trims, manual zooms, annotations or audio.
- 1440p MP4 export added.
- "Rife App Tutorials" is installed once as an editable example. It is not the default until you
  choose it.
- New: `src/lib/fork/brand/`, `src/components/fork/BrandPreset*`, `PresetThumbnail.tsx`,
  `electron/fork/examples/rife-app-tutorials.json`.
- Upstream files: `src/lib/ai-edition/stylePresets.ts`, `electron/ai-edition/style-preset-service.ts`,
  `electron/ai-edition/document-service.ts`, `src/lib/ai-edition/store/editorSettings.ts`,
  `src/lib/ai-edition/timeline/apply-auto-zooms.ts`, `src/components/ai-edition/StylePresetsMenu.tsx`,
  `recordingImport.ts`, `ExportDialog.tsx`, `src/lib/exporter/types.ts`, `mp4ExportSettings.ts`,
  `electron/cli/args.ts`, `src/lib/cliContracts.ts`, `src/cli/CliExportRunner.tsx`,
  `electron/mcp/media-tools.ts`, `src/lib/userPreferences.ts`, `electron/ipc/handlers.ts`,
  `electron/ipc/nativeBridge.ts`, `src/native/contracts.ts`, `client.ts`, `browserShim.ts`,
  locale files, `EditorTopBar.stylePresets.test.tsx`.

- Also touched: `src/components/ai-edition/NewEditorShell.module.css` (preset row alignment),
  `src/components/video-editor/projectPersistence.ts` (keeps a stored 1440p quality),
  `src/cli/exportProject.test.ts`.

## Black edge correction

- "Edges" section under the background settings: detect, preview, four pixel insets, reset, and
  optional automatic correction for new recordings, remembered in a Brand Preset.
- Non-destructive: a per-clip crop. Source recordings are never modified.
- See [docs/fork/capture-edges.md](docs/fork/capture-edges.md).
- New: `src/lib/fork/edges/`, `src/components/fork/EdgeSection.*`, `scripts/fork/edge-probe.swift`.
- Upstream files: `RightPanes.tsx`, `recordingImport.ts`, `documentWriteAudit.test.ts`.

## macOS integration, appearance and Settings

Menu bar controls, Dock and lifecycle settings, global shortcuts, System/Light/Dark appearance and
a sectioned Settings window. Details and the list of upstream files touched:
[docs/fork/macos-integration.md](docs/fork/macos-integration.md).

## Automation

- `fork-ci.yml`, `fork-upstream-sync.yml`, `fork-release-mac.yml`, `scripts/fork/upstream-sync.sh`,
  `scripts/fork/disable-upstream-workflows.sh`. Upstream workflow files are not edited.
- [docs/fork/upstream-sync.md](docs/fork/upstream-sync.md),
  [docs/fork/macos-release-signing.md](docs/fork/macos-release-signing.md).

## Merge hot spots

Upstream changes are most likely to conflict in `electron/main.ts`, `electron/ipc/handlers.ts`,
`RightPanes.tsx`, `StylePresetsMenu.tsx`, `editorSettings.ts`, `ExportDialog.tsx`,
`useScreenRecorder.ts`, `LaunchWindow.tsx`, `design-tokens.css` and the locale files. Keep both
intentions; rerun every check afterwards.
