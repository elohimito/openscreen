# Fork: macOS integration and appearance

Branch `feature/macos-integration-appearance`, based on upstream `main` at `dcc56c714`.

The text below was written on the feature branch, before it was merged. Since then the merged
build has been packaged and launched once on an Apple M1 Max: the HUD and permissions windows
opened, the editor switched between light and dark live, and the Settings window opened on its
General section. The menu bar, Dock behavior, login item, global shortcuts and every recording
step are still unverified: the manual steps at the end remain to be done.

## What was implemented

### A. Menu bar

On a MacBook with a camera notch, macOS silently hides the icons that do not fit to the right of
it. The app therefore asks for a spot near the right end the first time (`menuBarPosition.ts`).
Cmd-drag moves the icon, and the chosen spot is kept. If it is still hidden, remove other menu
bar icons.

The existing tray is extended on macOS; there is still only one tray icon.

- Idle: the monochrome template image. Recording: the record icon with the elapsed time
  beside it, labelled when paused.
- Idle menu: status, Start Recording, Record Entire Screen, Record a Window, Brand Preset
  for New Recordings (including None), Open OpenScreen, Open Most Recent Recording, Recent
  Projects, Settings, upstream's own tray entries, Quit OpenScreen Completely.
- During a take: status with elapsed time, Pause or Resume (where the recorder supports
  it), Stop, Open OpenScreen, Settings, Quit.
- Everything drives the existing HUD recorder. There is no second recording path.
- With Apple's source picker, Record Entire Screen and Record a Window open the picker
  narrowed to displays or windows. Where the app lists sources itself, Record Entire Screen
  offers each display and Record a Window opens the source selector.
- Open Most Recent Recording opens the project that uses the newest recording, or reveals
  the file in Finder if no project does.
- Starting a recording while the editor is open asks before closing it (and says to cancel
  if an export is running). With unsaved changes it refuses and asks you to save.
- No "record selected area" item: the app has no area recording.

Exclusion from recordings (read from the ScreenCaptureKit helper, not verified by
recording):

- Apple picker path: the app's whole bundle id and Notification Center are excluded.
- Older per-take path: the HUD, notes, camera preview and now the Settings window are
  excluded by window id.
- The menu bar itself is part of a full-display capture. The status icon, its elapsed time
  and an open menu cannot be promised to be absent. No native code was changed.

### B. Lifecycle settings (macOS, Settings, General)

| Setting | Default |
| --- | --- |
| Show menu bar icon | on |
| Show Dock icon when no window is open | on |
| Hide the Dock icon automatically when all windows are closed | on |
| Keep running when the main window is closed | on |
| Launch at login (installed app only) | off |
| Start silently in the menu bar (applies to every launch) | off |
| Open the main window when the Dock icon is clicked | on |

- With the defaults, the Dock icon shows while a window is open and hides when none is.
- With the menu bar icon off, the Dock icon stays and Dock clicks open the window, so the
  app is always reachable. A test checks every combination of the switches.
- `setLoginItemSettings` is called only when that switch is changed.
- The HUD close button closes to the menu bar when "keep running" is on; during a take it
  only hides the HUD. With "keep running" off it behaves as upstream does (quits).
- Quit and Cmd+Q quit. As upstream, quitting during a recording asks no confirmation.
- Fixed on the way: File menu actions are now ignored during a take and no longer act on a
  non-editor window that happens to be focused.

### C. Global shortcuts (Settings, Keyboard Shortcuts)

- Start recording, stop recording, pause or resume, open source selector: unset by default.
- Show main window is upstream's existing Open App shortcut (Cmd+Shift+O by default),
  edited in the same list.
- Refused: no Command or Option (function keys are fine), known macOS system shortcuts,
  the app's menu accelerators, and clashes with other global or in-app shortcuts. The
  Control key is not supported.
- A shortcut the system will not register is rejected when set, and flagged as inactive if
  it fails at launch. macOS does not always report that another app holds a shortcut.

### D. Appearance

- System (default), Light or Dark, through `nativeTheme.themeSource`, saved in
  `fork-settings.json`, applied live to every window, with a pre-paint script to avoid a
  flash.
- A stored `openscreen-theme` choice is carried over once. Note that upstream wrote
  `light` there whenever the editor mounted, so anyone who had opened the editor keeps
  Light until they pick System.
- Tokenized for light: HUD, device settings, source selector, permissions window, notes,
  tooltips, audio meter and range thumbs. The dark look is meant to be unchanged.
- Left dark on purpose: countdown overlay, camera preview and controls drawn over footage.
  Content, composition backgrounds, brand colors and export are not touched.
- A test computes WCAG contrast for key token pairs in both themes (text 4.5:1, icons 3:1).

### E. Settings window

Opened with Cmd+, from the app menu, from the menu bar, or from the editor's top bar menu.
Sections: General, Appearance, Recording, Keyboard Shortcuts, Brand Presets (choose the
default, show the folder), Export (default format and quality), Advanced (recordings
folder, diagnostics, permissions), About and Updates (version and build details only).

## Not done, partial or unverified

- Nothing was tested on a recording. The light theme has been looked at only on the editor,
  the Brand Presets menu and Settings, General. Expect some spacing or color fixes elsewhere.
- The color audit covers the files listed above. It is not a proof that no hardcoded color
  remains elsewhere in the editor.
- New strings in the 17 non-English `fork.json` files are English copies.
- No area recording. No native changes for menu bar exclusion.
- No quit confirmation during a recording.
- The Settings window is new; upstream's existing in-editor dialogs remain.
- Auto-update behaviour is not changed by this branch.

## Upstream files touched

- `electron/main.ts`, `electron/ipc/handlers.ts`, `electron/windows.ts`,
  `electron/preload.ts`, `electron/globalShortcut.ts`,
  `electron/native-bridge/screen/macPickerSession.ts`
- `index.html` (CRLF kept), `src/main.tsx`, `src/App.tsx`, `src/index.css`,
  `src/styles/design-tokens.css`
- `src/hooks/useTheme.ts` (rewritten, same API), `src/hooks/useScreenRecorder.ts`
- `src/contexts/I18nContext.tsx`, `src/contexts/ShortcutsContext.tsx`, `src/i18n/config.ts`
- `src/components/launch/`: `LaunchWindow.tsx` and `.module.css`, `HudControls.tsx`,
  `HudDeviceSettings.tsx`, `SourceSelector.tsx` and `.module.css`, `NotesWindow.tsx` and
  `.css`, `NotesToolbar.tsx`
- `src/components/permissions/PermissionsWindow.tsx`,
  `src/components/ui/tooltip.tsx`, `src/components/ui/audio-level-meter.tsx`
- `src/components/ai-edition/NewEditorShell.tsx`, `ExportDialog.tsx`,
  `v4/EditorTopBar.tsx`

New code lives in `electron/fork/`, `src/lib/fork/`, `src/hooks/fork/`,
`src/components/fork/` and `src/i18n/locales/*/fork.json`.

## Test results

- `npx tsc --noEmit` and `npx tsc -p tsconfig.test.json --noEmit`: pass.
- `npm run lint`: 0 errors, 40 warnings, none in files added here.
- `npm run i18n:check`: pass (17 locales, 8 namespaces).
- `npm run test`: 426 files passed, 1 skipped; 6173 tests passed, 13 skipped.
- `npx vite build`: succeeds.
- The full suite and the build ran before the last small change (no display submenu under
  Apple's picker). After it, both typechecks and the fork tests passed again.

## Manual test steps

Run the app on the Mac (`npm run dev` once the native helpers are built; use a packaged
build for steps 8 and 9).

1. Launch. Exactly one menu bar icon, monochrome in both a light and a dark menu bar. Start
   a second copy: no second icon or instance.
2. Menu bar, Record Entire Screen. The icon changes and the time counts up. Pause, resume
   and stop from the menu; the HUD agrees at each step and the take opens as usual. Repeat
   with Record a Window and Start Recording, and with two displays if you have them.
3. Watch that recording: check whether the HUD, Settings window, menu bar icon and an open
   menu appear.
4. Brand Preset submenu: pick a preset, record, and confirm the new project starts from it.
   Pick None and repeat.
5. With the editor open and saved, start a recording from the menu: confirm Cancel and
   Close both behave. With unsaved changes it must refuse.
6. Close every window. The Dock icon hides and the menu bar icon stays. Reopen from the
   menu bar. Open Most Recent Recording and a Recent Project both load the right thing.
7. Close the HUD during a take (it should only hide), then stop from the menu and play the
   file. Press Cmd+N and Cmd+O during a take: nothing happens.
8. Toggle each General switch, including menu bar icon off (Dock icon must remain and
   reopen the window). Cmd+Q and Quit OpenScreen Completely end the process.
9. Turn on Launch at login and Start silently; log out and in. Only the menu bar icon
   should appear. Turn both off and check System Settings, Login Items.
10. Set each global shortcut and use it with another app in front. Try Cmd+Shift+4,
    Cmd+Space and a duplicate: each must be refused. Relaunch: shortcuts persist.
11. Appearance: Light, Dark, System. With System, flip macOS appearance while the HUD,
    source selector, editor, Settings, permissions and notes windows are open, including
    during a recording and an export. Relaunch: the choice persists.
12. In Light, look over the HUD and its popovers, source selector, editor, timeline,
    dialogs, menus, tooltips, toasts, color pickers, empty and error states and scrollbars.
    Export the same project in both themes and compare: identical output.
13. Settings: change the export defaults and confirm the export dialog follows; change the
    language; reveal the presets and recordings folders; save diagnostics.
