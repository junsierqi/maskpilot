#!/usr/bin/env bash
set -euo pipefail

repo_root() {
  local script_dir
  script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  cd "$script_dir/../.." && pwd
}

load_config_path() {
  local root="$1"
  local config_path="${2:-config/chromium/chromium-paths.local.json}"
  local full_path
  case "$config_path" in
    /*|[A-Za-z]:/*) full_path="$config_path" ;;
    *) full_path="$root/$config_path" ;;
  esac

  if [[ ! -f "$full_path" ]]; then
    cat >&2 <<EOF
Missing $config_path.
Copy one example file to chromium-paths.local.json and edit paths:
  config/chromium/chromium-paths.linux.example.json
  config/chromium/chromium-paths.macos.example.json
  config/chromium/chromium-paths.windows.example.json
EOF
    exit 1
  fi

  printf '%s\n' "$full_path"
}

json_get() {
  local file="$1"
  local key="$2"
  node -e "const fs=require('fs'); const c=JSON.parse(fs.readFileSync(process.argv[1], 'utf8')); const v=c[process.argv[2]]; if (v === undefined || v === null) process.exit(2); process.stdout.write(String(v));" "$file" "$key"
}

prepend_depot_tools() {
  local depot_tools_dir="$1"

  if [[ ! -d "$depot_tools_dir" ]]; then
    echo "depot_tools not found: $depot_tools_dir" >&2
    exit 1
  fi

  export PATH="$depot_tools_dir:$PATH"
}

ensure_dir() {
  local dir="$1"
  if [[ ! -d "$dir" ]]; then
    mkdir -p "$dir"
  fi
}

