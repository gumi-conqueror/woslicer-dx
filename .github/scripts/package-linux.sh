#!/usr/bin/env bash
# Packages the Linux executable, its README and the notices as one .tar.zst, then checks the archive.
set -euo pipefail

case "$WOSLICER_BUILD_PROFILE" in debug|release) ;; *) exit 1 ;; esac
name="$(node -p 'require("./package.json").name')"
version="$(node -p 'require("./package.json").version')"
executable="${CARGO_TARGET_DIR:-src-tauri/target}/$RUST_TARGET/$WOSLICER_BUILD_PROFILE/$name"
test -s "$executable"

stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
mkdir "$stage/$name"
install -m 755 "$executable" "$stage/$name/$name"
install -m 644 src-tauri/linux/README.txt "$stage/$name/README.txt"
# The frontend build put these files beside the application.
notices="$(node -p 'Object.keys(require("./scripts/app-notices.json")).join(" ")')"
for file in $notices; do
  install -m 644 "dist/app-tauri/$file" "$stage/$name/$file"
done

destination="release/$RELEASE_PLATFORM"
archive="$destination/$name-$version-$RELEASE_PLATFORM.tar.zst"
mkdir -p "$destination"
# Sorted names, one time stamp and no owner names: the same files give the same archive.
# Desktop distributions install zstd by default: Debian and Ubuntu through initramfs-tools,
# Fedora and openSUSE through dracut, Arch through pacman.
tar --create --file - --sort=name --mtime="@$SOURCE_DATE_EPOCH" --owner=0 --group=0 --numeric-owner \
  --directory "$stage" "$name" | zstd -19 --quiet > "$archive"

mkdir "$stage/check"
tar --extract --zstd --file "$archive" --directory "$stage/check"
diff --recursive "$stage/$name" "$stage/check/$name"
test -x "$stage/check/$name/$name"
tar --list --verbose --zstd --file "$archive"
echo "Verified $archive"
