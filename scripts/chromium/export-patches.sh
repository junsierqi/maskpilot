#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=_common.sh
source "$script_dir/_common.sh"

root="$(repo_root)"
config_file="$(load_config_path "$root" "${1:-config/chromium/chromium-paths.local.json}")"
output_dir="$(node "$root/scripts/artifacts/paths.mjs" validate "${2:-artifacts/evidence/patch-exports}")"
export TMPDIR="$(node "$root/scripts/artifacts/paths.mjs" directory scratch)"
export TMP="$TMPDIR" TEMP="$TMPDIR" PYTHONDONTWRITEBYTECODE=1
source_dir="$(json_get "$config_file" sourceDir)"

if [[ ! -d "$source_dir" ]]; then
  echo "Chromium source dir not found: $source_dir" >&2
  exit 1
fi

ensure_dir "$output_dir"
patch_file="$(node -e 'const fs=require("node:fs"),path=require("node:path");const root=fs.mkdtempSync(path.join(process.argv[1],"attempt-"));process.stdout.write(path.join(root,"maskpilot.patch"));' "$output_dir")"

cd "$source_dir"
if ! git diff --binary --output="$patch_file"; then
  rm -f -- "$patch_file"
  exit 1
fi
echo "Exported patch to $patch_file"

