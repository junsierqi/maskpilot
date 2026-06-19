#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=_common.sh
source "$script_dir/_common.sh"

root="$(repo_root)"
config_file="$(load_config_path "$root" "${1:-config/chromium/chromium-paths.local.json}")"
output_dir="${2:-$(json_get "$config_file" patchDir)}"
source_dir="$(json_get "$config_file" sourceDir)"

if [[ ! -d "$source_dir" ]]; then
  echo "Chromium source dir not found: $source_dir" >&2
  exit 1
fi

ensure_dir "$output_dir"
timestamp="$(date +%Y%m%d-%H%M%S)"
patch_file="$output_dir/maskpilot-$timestamp.patch"

cd "$source_dir"
git diff --binary > "$patch_file"
echo "Exported patch to $patch_file"

