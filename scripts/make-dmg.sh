#!/bin/sh
# Optional Apple Silicon installer, built from the local package:mac release.
# npm run dmg -- [release.zip | Product.app] [output.dmg]
set -eu

if [ "$(uname -s)" != Darwin ]; then
  echo "DMG creation requires macOS." >&2
  exit 1
fi
if [ "$#" -gt 2 ]; then
  echo "Usage: npm run dmg -- [release.zip | Product.app] [output.dmg]" >&2
  exit 1
fi
project=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
name=$(node -p 'require(process.argv[1]).productName' "$project/package.json")
version=$(node -p 'require(process.argv[1]).version' "$project/package.json")
slug=$(printf '%s' "$name" | tr ' ' '-')
release="$project/release/v$version"
stem="$slug-$version-macOS-Apple-Silicon"
source_path=${1:-"$release/$stem.zip"}
output=${2:-"$release/$stem.dmg"}
if [ ! -e "$source_path" ]; then
  echo "Package not found: $source_path. Build the ZIP first with npm run package:mac." >&2
  exit 1
fi
case "$output" in
  *.dmg) ;;
  *) echo "Expected a .dmg output path." >&2; exit 1 ;;
esac
output_dir=$(dirname "$output")
mkdir -p "$output_dir"
system_temp=$(/usr/bin/getconf DARWIN_USER_TEMP_DIR)
stage=$(mktemp -d "${system_temp%/}/c64-modern-dmg.XXXXXX")
publication=''
verify_mount="$stage/verify"
mkdir "$verify_mount"
cleanup() {
  if [ -d "$verify_mount" ] && [ "$(stat -f %d "$verify_mount")" != "$(stat -f %d "$stage")" ]; then
    hdiutil detach -quiet "$verify_mount" || return 1
  fi
  rm -r "$stage"
  if [ -n "$publication" ] && [ -f "$publication" ]; then rm "$publication"; fi
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

case "$source_path" in
  *.zip)
    /usr/bin/ditto -x -k "$source_path" "$stage/extracted"
    contents="$stage/extracted/$name-darwin-arm64"
    ;;
  *.app)
    contents="$stage/app"
    mkdir "$contents"
    /usr/bin/ditto --norsrc --noextattr "$source_path" "$contents/$name.app"
    ;;
  *) echo "Expected the Apple Silicon release ZIP or its .app bundle." >&2; exit 1 ;;
esac

app="$contents/$name.app"
[ -d "$app" ] || { echo "Package does not contain $name.app." >&2; exit 1; }
bundle_version=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$app/Contents/Info.plist")
[ "$bundle_version" = "$version" ] || { echo "Expected app version $version, found $bundle_version." >&2; exit 1; }
/usr/bin/lipo "$app/Contents/MacOS/$name" -verify_arch arm64
/usr/bin/codesign --verify --deep --strict "$app"
ln -s /Applications "$contents/Applications"

# A native APFS image preserves the signed Electron bundle's attributes.
hdiutil create -quiet -fs APFS -volname "$name" -srcfolder "$contents" -format UDZO "$stage/install.dmg"
hdiutil verify -quiet "$stage/install.dmg"
hdiutil attach -quiet -readonly -nobrowse -noautoopen -mountpoint "$verify_mount" "$stage/install.dmg"
/usr/bin/codesign --verify --deep --strict "$verify_mount/$name.app"
[ "$(readlink "$verify_mount/Applications")" = '/Applications' ]
hdiutil detach -quiet "$verify_mount"
# The completed file crosses volumes via a sibling temporary file. A failed
# copy leaves the previous installer intact, including on a synced drive.
publication=$(mktemp "$output_dir/.modern-image.XXXXXX")
cp -p "$stage/install.dmg" "$publication"
mv -f "$publication" "$output"
publication=''
printf '%s\n' "$output"
