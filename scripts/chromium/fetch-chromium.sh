#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=_common.sh
source "$script_dir/_common.sh"

root="$(repo_root)"
config_file="$(load_config_path "$root" "${1:-config/chromium/chromium-paths.local.json}")"

source_root="$(json_get "$config_file" sourceRoot)"
source_dir="$(json_get "$config_file" sourceDir)"
depot_tools_dir="$(json_get "$config_file" depotToolsDir)"

prepend_depot_tools "$depot_tools_dir"
ensure_dir "$source_root"

if [[ -d "$source_dir" ]]; then
  echo "Chromium source already exists: $source_dir"
  echo "Use sync-chromium.sh instead."
  exit 1
fi

cd "$source_root"
fetch chromium

