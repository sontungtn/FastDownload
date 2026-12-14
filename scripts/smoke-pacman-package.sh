#!/usr/bin/env bash
set -euo pipefail

# The official Arch Linux image is x86_64. ARM archives are inspected by the
# cross-platform verifier on their native build runner, not run under emulation.
artifact_dir="$(cd "${1:?Expected release directory}" && pwd)"
shopt -s nullglob
packages=("$artifact_dir"/*-x64.pacman)
if (( ${#packages[@]} != 1 )); then
  echo 'Expected exactly one x64 pacman package' >&2
  exit 1
fi

docker run --rm --platform linux/amd64 \
  --mount "type=bind,src=$artifact_dir,dst=/artifacts,readonly" \
  --env "MOTRIX_PACKAGE=/artifacts/$(basename "${packages[0]}")" \
  archlinux:base bash -euo pipefail -c '
    pacman -Syu --noconfirm
    pacman -U --noconfirm "$MOTRIX_PACKAGE"
    pacman -Qk fastdownload
    test "$(readlink -f /usr/bin/fastdownload)" = /opt/FastDownload/fastdownload
    test -f /usr/share/applications/fastdownload.desktop
    test -f /usr/share/icons/hicolor/256x256/apps/fastdownload.png
    test "$(cat /opt/FastDownload/resources/package-type)" = pacman
    ldd /opt/FastDownload/fastdownload > /tmp/fastdownload-ldd.log
    cat /tmp/fastdownload-ldd.log
    if grep -q "not found" /tmp/fastdownload-ldd.log; then
      echo "Packaged Electron has unresolved runtime dependencies" >&2
      exit 1
    fi
    /opt/FastDownload/resources/extra/linux/x64/aria2c --version
    # Reinstallation exercises post_upgrade as well as post_install.
    pacman -U --noconfirm "$MOTRIX_PACKAGE"
    test -x /usr/bin/fastdownload
    pacman -R --noconfirm fastdownload
    test ! -e /opt/FastDownload
    test ! -e /usr/share/applications/fastdownload.desktop
    test ! -L /usr/bin/fastdownload
  '
