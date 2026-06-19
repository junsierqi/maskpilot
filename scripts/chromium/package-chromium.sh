#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=_common.sh
source "$script_dir/_common.sh"

root="$(repo_root)"
config_file="$(load_config_path "$root" "${1:-config/chromium/chromium-paths.local.json}")"

build_dir="$(json_get "$config_file" buildDir)"
dist_dir="$(json_get "$config_file" distDir)"
target_os="$(json_get "$config_file" targetOs)"

ensure_dir "$dist_dir"

case "$target_os" in
  linux)
    source_binary="$build_dir/chrome"
    target_dir="$dist_dir/linux-dev"
    ensure_dir "$target_dir"
    if [[ ! -f "$source_binary" ]]; then
      echo "Chrome binary not found: $source_binary" >&2
      exit 1
    fi
    cp "$source_binary" "$target_dir/chrome"
    ;;
  mac)
    source_app="$build_dir/Chromium.app"
    target_dir="$dist_dir/macos-dev"
    ensure_dir "$target_dir"
    if [[ ! -d "$source_app" ]]; then
      echo "Chromium.app not found: $source_app" >&2
      exit 1
    fi
    rm -rf "$target_dir/Chromium.app"
    cp -R "$source_app" "$target_dir/Chromium.app"
    ;;
  win)
    source_binary="$build_dir/chrome.exe"
    target_dir="$dist_dir/win64-dev"
    ensure_dir "$target_dir"
    if [[ ! -f "$source_binary" ]]; then
      echo "chrome.exe not found: $source_binary" >&2
      exit 1
    fi
    cp "$source_binary" "$target_dir/chrome.exe"
    ;;
  *)
    echo "Unsupported targetOs: $target_os" >&2
    exit 1
    ;;
esac

echo "Packaged Chromium to $target_dir"

