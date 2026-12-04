# macOS builds of the fork

The fork's builds are **unsigned in Apple's sense**: they carry only an ad-hoc signature, with no
Developer ID certificate and no notarization. That costs nothing, and it means macOS will warn
before running them. Use them on your own Macs.

## Building a release

**Actions > Fork - macOS release (unsigned) > Run workflow.**

| Input | Meaning |
|---|---|
| `arch` | `arm64` (Apple silicon, default), `x64` (Intel, built on `macos-15-intel`), or `both` |
| `draft_release` | also attach the files to a **draft** GitHub release |

It always builds the current tip of `custom`. Expect a long run: ffmpeg, the compositor and the
whisper.cpp speech-to-text helper are compiled from source, and nothing is cached on purpose. No
secrets or paid services are used.

Output, per architecture: `<name>-<version>-macOS-<arch>-unsigned.dmg`, the same app as `.zip`,
and a `.sha256` file. Artifacts are kept for 30 days. A draft release is tagged
`fork-mac-<date>-<run>` when published; do not rename it to `v...`, which matches upstream's build
and publishing triggers.

### What `electron-builder.custom.json5` must provide

The workflow packages with `--config electron-builder.custom.json5`, which `extends`
`electron-builder.json5`. It needs:

- its own `appId` (the workflow refuses upstream's) and `productName`;
- `"publish": null`;
- a way past `scripts/after-pack.cjs`, which throws when there is no publish config. Setting
  `"afterPack": null` does that.

## Installing

1. Download the artifact (GitHub wraps it in a zip) or the files from the draft release.
2. Optionally verify them: `shasum -a 256 -c *.sha256`.
3. Open the `.dmg` and drag the app into **Applications**. Pick `arm64` for Apple silicon and
   `x64` for Intel.

### Getting past Gatekeeper

Only do this for a build you produced yourself.

- **macOS 15 (Sequoia) and later:** open the app and dismiss the warning. Go to **System Settings >
  Privacy & Security**, scroll to Security, click **Open Anyway**, and authenticate.
- **macOS 13 and 14:** Control-click the app in Applications, choose **Open**, then **Open** again.
- **If macOS says the app is "damaged" or offers no way to open it**, remove the quarantine flag
  from this one app (replace `<App>` with its name):

  ```sh
  xattr -dr com.apple.quarantine "/Applications/<App>.app"
  ```

Do not turn Gatekeeper off system-wide.

## Permissions

The app's menu bar icon has **Permissions...**, which lists each one with a button to grant it. They
are also under **System Settings > Privacy & Security**.

| Permission | Needed for | Notes |
|---|---|---|
| Screen Recording | capturing the screen on macOS 13 to 15.1 (also covers system audio) | On 15.2+ Apple's source picker grants access instead, and system audio asks for **System Audio Recording Only**. macOS 15+ may re-ask from time to time. |
| Accessibility | cursor shape and clicks in the default editable cursor mode | Add the app under Accessibility if no prompt appears, then press record again. |
| Microphone | voice recording | Microphone recording needs macOS 15 or later. |
| Camera | webcam overlay | Asked when first used. |

Quit and reopen the app if a newly granted permission does not take effect.

### After every new build

macOS ties these grants to the code signature. An ad-hoc signature is different for every build, so
**expect to grant permissions again after each update**, even though System Settings may still show
the old entry as enabled. Remove the stale entry there, or reset this app's grants and relaunch:

```sh
id=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "/Applications/<App>.app/Contents/Info.plist")
tccutil reset ScreenCapture "$id"
tccutil reset Accessibility "$id"
tccutil reset Microphone "$id"
tccutil reset Camera "$id"
```

Always pass the bundle id. `tccutil reset ScreenCapture` alone resets every app.

## Limits of these builds

- **No automatic updates.** The fork's builds report the install channel `fork`
  (`electron/install-channel.ts`) and carry no update feed, so the app neither checks for nor
  offers upstream releases. To update, merge the upstream sync PR, build again and replace the app.
- Intel builds have no camera background effects (no ONNX Runtime is published for Intel Macs).
- The speech-to-text model is downloaded on first use.

## Developer ID signing and notarization (optional, paid, not set up)

Nothing above needs this. It is only worth it to give the app to other people without Gatekeeper
steps, or to keep permission grants across updates.

It requires:

1. Membership in the **Apple Developer Program**, which **costs money** (US$99 per year at the time
   of writing; check Apple's current price).
2. A **Developer ID Application** certificate, exported with its private key as a `.p12`.
3. An app-specific password for the Apple ID (or an App Store Connect API key) for notarization.
4. Actions secrets. Upstream's `build.yml` uses `MAC_CERTIFICATE_P12` (base64),
   `MAC_CERTIFICATE_PASSWORD`, `MAC_CSC_NAME` (identity name without the
   `Developer ID Application:` prefix), `APPLE_ID`, `APPLE_TEAM_ID` and
   `APPLE_APP_SPECIFIC_PASSWORD`.
5. Workflow changes: import the certificate into a temporary keychain, let electron-builder sign
   with the hardened runtime and `macos.entitlements` (instead of the ad-hoc step), sign the DMG,
   `xcrun notarytool submit --wait`, then `xcrun stapler staple`. The macOS job in upstream's
   `.github/workflows/build.yml` is a working reference.

If you add it, keep it as a separate workflow or a clearly separate path, put the secrets in a
protected environment, and keep the unsigned build available. Switching from ad-hoc to Developer ID
changes the signature once more, so permissions must be granted one final time.
