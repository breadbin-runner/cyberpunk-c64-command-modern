#!/bin/sh
# Use LLVM-MinGW UCRT (x86_64-w64-mingw32-clang) on PATH.
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
release="$root/release/ffmpeg-windows"
mkdir -p "$release"
work=$(mktemp -d "${TMPDIR:-/tmp}/c64-ffmpeg-win.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
archive=ffmpeg-7.1.6.tar.xz
checksum=d1406dea139dba8b99409d78222272fe25fe30cc5dad7e11c70874f45e4ed17f
if [ -n "${FFMPEG_SOURCE:-}" ]; then
  cp "$FFMPEG_SOURCE" "$work/$archive"
else
  curl -fsSL --retry 2 "https://ffmpeg.org/releases/$archive" -o "$work/$archive"
fi
cd "$work"
echo "$checksum  $archive" | shasum -a 256 -c -
tar -xJf "$archive"
cd ffmpeg-7.1.6
set -- --target-os=mingw32 --arch=x86_64 --enable-cross-compile \
  --cross-prefix=x86_64-w64-mingw32- --cc=x86_64-w64-mingw32-clang \
  --disable-everything --disable-autodetect --disable-doc --disable-debug \
  --disable-x86asm --disable-ffplay --disable-ffprobe --disable-avdevice \
  --enable-ffmpeg --enable-network --enable-schannel --enable-swresample --enable-swscale \
  --enable-protocol=file,pipe,http,https,tcp,tls,crypto \
  --enable-demuxer=mp3,aac,ogg,mov,mpegts,hls,rawvideo,pcm_s16le \
  --enable-decoder=mp3,aac,vorbis,opus,pcm_s16le,pcm_s8,rawvideo,mpeg4 \
  --enable-parser=mpegaudio,aac,vorbis,opus,mpeg4video \
  --enable-encoder=pcm_s16le,pcm_s8,mpeg4,aac --enable-muxer=pcm_s16le,pcm_s8,mp4 \
  --enable-filter=aresample,aformat,scale,setsar,format
./configure "$@"
make -j "${JOBS:-6}" ffmpeg.exe
cp "$work/$archive" "$release/$archive"
cp ffmpeg.exe "$release/ffmpeg.exe"
cp COPYING.LGPLv2.1 "$release/FFMPEG-LICENSE.txt"
{ printf 'FFmpeg 7.1.6 (LGPL v2.1+)\nSource: https://ffmpeg.org/releases/%s\nSHA-256: %s\nConfigure:' "$archive" "$checksum"; printf ' %s' "$@"; printf '\n'; x86_64-w64-mingw32-clang --version | head -1; } > "$release/FFMPEG-BUILD.txt"
