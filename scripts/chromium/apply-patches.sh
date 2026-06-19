#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=_common.sh
source "$script_dir/_common.sh"

root="$(repo_root)"
config_file="$(load_config_path "$root" "${1:-config/chromium/chromium-paths.local.json}")"
patch_dir="${2:-$(json_get "$config_file" patchDir)}"
source_dir="$(json_get "$config_file" sourceDir)"

if [[ ! -d "$source_dir" ]]; then
  echo "Chromium source dir not found: $source_dir" >&2
  exit 1
fi

if [[ ! -d "$patch_dir" ]]; then
  echo "Patch dir not found: $patch_dir" >&2
  exit 1
fi

shopt -s nullglob
patches=("$patch_dir"/*.patch)

if [[ "${#patches[@]}" -eq 0 ]]; then
  echo "No patch files found in $patch_dir"
  exit 0
fi

cd "$source_dir"
for patch_file in "${patches[@]}"; do
  echo "Applying $patch_file"
  git apply --index "$patch_file"
done

