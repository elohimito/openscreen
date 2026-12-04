#!/usr/bin/env bash
# Builds the fork's macOS app on this Mac: native helpers, compositor, renderer, package.
# Usage: scripts/fork-build-mac.sh [--dir]     (--dir skips the dmg/zip, for a quick check)
set -euo pipefail
cd "$(dirname "$0")/.."

case "$(uname -m)" in
	arm64) eb_arch=arm64 ;;
	x86_64) eb_arch=x64 ;;
	*) echo "Unsupported architecture: $(uname -m)" >&2; exit 1 ;;
esac

command -v cargo >/dev/null || export PATH="$HOME/.cargo/bin:$PATH"
xcodebuild -version >/dev/null 2>&1 || export OPENSCREEN_ALLOW_COMMAND_LINE_TOOLS=1
# Ad-hoc only: never pick up a signing identity that happens to be in the keychain.
export CSC_IDENTITY_AUTO_DISCOVERY=false

npm run build:native:mac
npm run fetch:ffmpeg:mac
npm run fetch:onnxruntime
# The speech-to-text helper: upstream's CI build of these exact sources (needs `gh`).
bash scripts/stage-whisper-stt.sh "darwin-$eb_arch"
npm run build:native:compositor:mac
npx tsc
npx vite build
npm run licenses:generate

eb() { npx electron-builder --config electron-builder.custom.json5 --publish never "$@"; }
eb --mac --"$eb_arch" --dir

if [ "$eb_arch" = arm64 ]; then out=mac-arm64; else out=mac; fi
version=$(node -p 'require("./package.json").version')
app="release/$version/$out/OpenScreen Custom.app"
# Not a Developer ID signature. It seals the bundle under its own identifier, which macOS
# needs to attach permissions to it (same as fork-release-mac.yml).
codesign --force --deep --sign - --options runtime --entitlements macos.entitlements "$app"
codesign --verify --deep --strict "$app"

if [ "${1:-}" != "--dir" ]; then
	# The target is named so that it replaces the config list, which also asks for the other arch.
	eb --mac dmg --"$eb_arch" --prepackaged "$app"
fi
echo "App: $app"
ls "release/$version"
