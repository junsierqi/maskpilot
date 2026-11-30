#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=_common.sh
source "$script_dir/_common.sh"

root="$(repo_root)"
config_file="$(load_config_path "$root" "${1:-config/chromium/chromium-paths.local.json}")"

source_dir="$(json_get "$config_file" sourceDir)"
build_dir="$(node "$root/scripts/artifacts/paths.mjs" validate "$(json_get "$config_file" buildDir)")"
export TMPDIR="$(node "$root/scripts/artifacts/paths.mjs" directory scratch)"
export TMP="$TMPDIR" TEMP="$TMPDIR" PYTHONDONTWRITEBYTECODE=1
depot_tools_dir="$(json_get "$config_file" depotToolsDir)"
gn_args="$(json_get "$config_file" gnArgs)"

prepend_depot_tools "$depot_tools_dir"

if [[ ! -d "$source_dir" ]]; then
  echo "Chromium source dir not found: $source_dir" >&2
  exit 1
fi

cd "$source_dir"

if [[ ! -d "$build_dir" ]]; then
  gn gen "$build_dir" --args="$gn_args"
fi

autoninja -C "$build_dir" chrome

