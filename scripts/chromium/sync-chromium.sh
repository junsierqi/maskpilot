#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=_common.sh
source "$script_dir/_common.sh"

root="$(repo_root)"
config_file="$(load_config_path "$root" "${1:-config/chromium/chromium-paths.local.json}")"

source_dir="$(json_get "$config_file" sourceDir)"
depot_tools_dir="$(json_get "$config_file" depotToolsDir)"

prepend_depot_tools "$depot_tools_dir"

if [[ ! -d "$source_dir" ]]; then
  echo "Chromium source dir not found: $source_dir" >&2
  echo "Run fetch-chromium.sh first." >&2
  exit 1
fi

cd "$source_dir"
gclient sync

