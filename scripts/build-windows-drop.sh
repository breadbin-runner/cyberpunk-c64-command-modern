#!/bin/sh
# Cross-build for the packaged x64 executable only. Normal Windows development uses node-gyp.
set -eu
cd "$(dirname "$0")/.."
electron=${1:?Pass the verified electron.exe for the target release}
work=$(mktemp -d "${TMPDIR:-/tmp}/c64-drop.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
x86_64-w64-mingw32-clang++ -O2 -std=c++17 -DNAPI_VERSION=8 -DNOMINMAX \
  -DNODE_GYP_MODULE_NAME=native_ole_drop "-I${NODE_INCLUDE:-/usr/local/include/node}" \
  -c native/native_ole_drop.cc -o "$work/drop.o"
llvm-readobj --coff-exports "$electron" | awk '/Name: napi_/ {print $2}' >"$work/exports"
llvm-nm --undefined-only "$work/drop.o" | awk '/ U napi_/ {print $2}' >"$work/imports"
test -s "$work/imports"
while read -r name; do grep -Fxq "$name" "$work/exports" || { echo "Missing export $name"; exit 1; }; done < "$work/imports"
{ echo 'LIBRARY "Cyberpunk C64 Command.exe"'; echo EXPORTS; cat "$work/imports"; } > "$work/node.def"
llvm-dlltool -m i386:x86-64 -d "$work/node.def" -l "$work/libnode.a"
dest=native/build/Release
mkdir -p "$dest"
x86_64-w64-mingw32-clang++ -shared -static -s "$work/drop.o" "$work/libnode.a" \
  -lole32 -lshell32 -luuid -luser32 -o "$dest/native_ole_drop.node"
llvm-readobj --coff-imports "$dest/native_ole_drop.node" | grep 'Name: '

x86_64-w64-mingw32-clang++ -O2 -std=c++17 -static -s native/windows_lan.cc \
  -liphlpapi -lws2_32 -o "$dest/c64-windows-lan.exe"
llvm-readobj --coff-imports "$dest/c64-windows-lan.exe" | grep -E 'Name: |ResolveIpNetEntry2|GetBestInterfaceEx|GetBestRoute2'
