#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=_common.sh
source "$script_dir/_common.sh"

root="$(repo_root)"
config_file="$(load_config_path "$root" "${1:-config/chromium/chromium-paths.local.json}")"

echo "RepoRoot:      $root"
echo "SourceMode:    $(json_get "$config_file" sourceMode)"
echo "SourceRoot:    $(json_get "$config_file" sourceRoot)"
echo "SourceDir:     $(json_get "$config_file" sourceDir)"
echo "BuildDir:      $(json_get "$config_file" buildDir)"
echo "DistDir:       $(json_get "$config_file" distDir)"
echo "PatchDir:      $(json_get "$config_file" patchDir)"
echo "OverlayDir:    $(json_get "$config_file" overlayDir)"
echo "DepotToolsDir: $(json_get "$config_file" depotToolsDir)"
echo "TargetOs:      $(json_get "$config_file" targetOs)"
echo "TargetCpu:     $(json_get "$config_file" targetCpu)"
echo "GnArgs:        $(json_get "$config_file" gnArgs)"

