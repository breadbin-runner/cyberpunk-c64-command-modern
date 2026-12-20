#!/bin/sh
# Start per Doppelklick oder im Terminal mit ./Mac-Build.command
set -eu
cd "$(dirname "$0")"
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
if [ "$(uname -s)-$(uname -m)" != 'Darwin-arm64' ]; then
  echo 'Dieser Build ist für einen Mac mit Apple Silicon vorgesehen.' >&2
  exit 1
fi
command -v npm >/dev/null || { echo 'Bitte zuerst Node.js 24 mit npm installieren.' >&2; exit 1; }
xcrun --find swiftc >/dev/null || { echo 'Bitte die Xcode Command Line Tools installieren.' >&2; exit 1; }
if [ ! -x weltradio/ffmpeg ]; then
  node scripts/prepare-ffmpeg.cjs "${1:-../FFmpeg}"
fi
npm ci
npm run check
npm test
npm run package:mac
