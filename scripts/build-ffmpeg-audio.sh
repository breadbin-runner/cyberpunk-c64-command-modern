#!/bin/sh
set -eu

root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
version=7.1.6
checksum=d1406dea139dba8b99409d78222272fe25fe30cc5dad7e11c70874f45e4ed17f
archive="ffmpeg-$version.tar.xz"
release="$root/release/ffmpeg-source"
work=$(mktemp -d "${TMPDIR:-/tmp}/c64-ffmpeg.XXXXXXXX")
trap 'rm -rf "$work"' EXIT HUP INT TERM
if [ "$(uname -s)" != Darwin ] || [ "$(uname -m)" != arm64 ]; then
  echo 'This build requires macOS on Apple Silicon.' >&2; exit 1
fi
mkdir -p "$release"
if [ -n "${FFMPEG_SOURCE:-}" ]; then
  cp "$FFMPEG_SOURCE" "$work/$archive"
else
  curl -fL --retry 2 "https://ffmpeg.org/releases/$archive" -o "$work/$archive"
fi
actual=$(shasum -a 256 "$work/$archive" | cut -d ' ' -f 1)
if [ "$actual" != "$checksum" ]; then echo 'FFmpeg source checksum mismatch.' >&2; exit 1; fi
tar -xJf "$work/$archive" -C "$work"
cd "$work/ffmpeg-$version"
set -- --disable-everything --disable-autodetect --disable-doc --disable-debug \
  --disable-ffplay --disable-ffprobe --disable-avdevice --disable-swscale \
  --enable-ffmpeg --enable-network --enable-securetransport --enable-swresample \
  --enable-protocol=file,pipe,http,https,tcp,tls,crypto \
  --enable-demuxer=mp3,aac,ogg,mov,mpegts,hls \
  --enable-decoder=mp3,aac,vorbis,opus,pcm_s16le,pcm_s8 \
  --enable-parser=mpegaudio,aac,vorbis,opus \
  --enable-encoder=pcm_s16le,pcm_s8 --enable-muxer=pcm_s16le,pcm_s8 \
  --enable-filter=aresample,aformat
./configure "$@"
make -j "$(sysctl -n hw.ncpu)" ffmpeg
./ffmpeg -version > "$work/version.txt"
if grep -Eq -- '--enable-gpl|--enable-nonfree' "$work/version.txt"; then echo 'Unexpected FFmpeg license options.' >&2; exit 1; fi
cp "$work/$archive" "$release/$archive"
cp ffmpeg "$release/ffmpeg"
cp COPYING.LGPLv2.1 "$release/FFMPEG-LICENSE.txt"
{ printf 'FFmpeg %s\nSource: https://ffmpeg.org/releases/%s\nSHA-256: %s\nConfigure:' "$version" "$archive" "$checksum"; printf ' %s' "$@"; printf '\n'; cat "$work/version.txt"; } > "$release/FFMPEG-BUILD.txt"
echo "Built $release/ffmpeg; validate station playback before installing it."
