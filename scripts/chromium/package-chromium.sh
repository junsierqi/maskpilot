#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=_common.sh
source "$script_dir/_common.sh"

root="$(repo_root)"
config_file="$(load_config_path "$root" "${1:-config/chromium/chromium-paths.local.json}")"

build_dir="$(json_get "$config_file" buildDir)"
dist_dir="$(node "$root/scripts/artifacts/paths.mjs" validate "$(json_get "$config_file" distDir)")"
export TMPDIR="$(node "$root/scripts/artifacts/paths.mjs" directory scratch)"
export TMP="$TMPDIR" TEMP="$TMPDIR" PYTHONDONTWRITEBYTECODE=1
target_os="$(json_get "$config_file" targetOs)"

if [[ "$target_os" == "win" ]]; then
  if ! command -v powershell.exe >/dev/null 2>&1; then
    echo "Windows packaging requires Windows PowerShell to configure native sandbox installation access." >&2
    exit 1
  fi
  probe_args=()
  if [[ "${2:-}" == "--fixture-only-skip-runtime-probe" ]]; then probe_args+=("-SkipRuntimeProbe"); fi
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$script_dir/package-chromium.ps1" -ConfigPath "$config_file" "${probe_args[@]}"
  exit
fi

# Publish only a verified sibling staging directory; keep the previous package on failure.
resolve_path() { node -e 'process.stdout.write(require("node:path").resolve(process.argv[1],process.argv[2]))' "$root" "$1"; }
build_dir="$(resolve_path "$build_dir")"
dist_dir="$(resolve_path "$dist_dir")"
case "$target_os" in
  linux) source_binary="$build_dir/chrome"; package_target="$dist_dir/linux-dev" ;;
  mac) source_binary="$build_dir/Chromium.app"; package_target="$dist_dir/macos-dev" ;;
  *) echo "Unsupported targetOs: $target_os" >&2; exit 1 ;;
esac
if [[ ! -e "$source_binary" ]]; then echo "Chromium runtime not found: $source_binary" >&2; exit 1; fi
# Validate existing ancestors before any recursive copy or replacement.
source_dir="$(json_get "$config_file" sourceDir)"
source_dir="$(resolve_path "$source_dir")"
node "$script_dir/assert-package-roots.mjs" "$package_target" "$build_dir" "$source_dir"
node --input-type=commonjs - "$package_target" <<'NODE'
const fs=require("node:fs"),p=require("node:path");
const [target]=process.argv.slice(2);
for(let cursor=target;;cursor=p.dirname(cursor)) {
  try {if(fs.lstatSync(cursor).isSymbolicLink())throw Error("Package target contains a symbolic link.");}
  catch(error){if(error.code!=="ENOENT")throw error;}
  if(p.dirname(cursor)===cursor)break;
}
const visited=new Set();
function check(path){
  const canonical=fs.realpathSync(path),child=p.relative(target,canonical);
  if(p.isAbsolute(child)||child===".."||child.startsWith(".."+p.sep))throw Error("Package link escaped its target.");
  if(visited.has(canonical))return;visited.add(canonical);
  if(fs.statSync(path).isDirectory())for(const name of fs.readdirSync(path))check(p.join(path,name));
}
if(fs.existsSync(target))check(target);
NODE
ensure_dir "$dist_dir"
staging="$(mktemp -d "$dist_dir/.maskpilot-stage-XXXXXX")"
backup=""
cleanup() {
  local result=$?
  if [[ -n "$backup" && -d "$backup" && ! -e "$package_target" ]]; then mv "$backup" "$package_target"; fi
  case "$staging" in "$dist_dir"/.maskpilot-stage-*) rm -rf -- "$staging" ;; esac
  exit "$result"
}
trap cleanup EXIT
if [[ "$target_os" == "linux" ]]; then
  cp "$source_binary" "$staging/chrome"
  if [[ "${2:-}" == "--fixture-only-skip-runtime-probe" ]]; then
  find "$build_dir" -maxdepth 1 -type f \( -name "*.so" -o -name "*.pak" -o -name "*.bin" -o -name "*.dat" -o -name "vk_swiftshader_icd.json" \) -exec cp {} "$staging/" \;
  for runtime_dir in locales resources MEIPreload angledata; do
    if [[ -d "$build_dir/$runtime_dir" ]]; then cp -R "$build_dir/$runtime_dir" "$staging/$runtime_dir"; fi
  done
  else
    node "$script_dir/copy-runtime-dependencies.mjs" "$source_dir" "$build_dir" "$staging" "$target_os"
  fi
  executable="$staging/chrome"
else
  cp -R "$source_binary" "$staging/Chromium.app"
  executable="$staging/Chromium.app/Contents/MacOS/Chromium"
fi
if [[ "${2:-}" != "--fixture-only-skip-runtime-probe" ]]; then
  loader="$(node -e 'process.stdout.write(require("node:url").pathToFileURL(process.argv[1]).href)' "$root/node_modules/tsx/dist/loader.mjs")"
  node --import "$loader" "$script_dir/verify-package-runtime.ts" "$staging" "$executable"
fi
if [[ -e "$package_target" ]]; then
  backup="$(mktemp -d "$dist_dir/.maskpilot-backup-XXXXXX")"
  rmdir "$backup"
  mv "$package_target" "$backup"
fi
mv "$staging" "$package_target"
if [[ -n "$backup" ]]; then
  case "$backup" in "$dist_dir"/.maskpilot-backup-*) rm -rf -- "$backup" ;; esac
  backup=""
fi
echo "Packaged Chromium to $package_target"
