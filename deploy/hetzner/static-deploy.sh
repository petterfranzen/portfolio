#!/usr/bin/env bash
# Forced command for the static-sites CI key on the Hetzner box (see README.md).
# The key can run nothing but this script, and SSH_ORIGINAL_COMMAND is treated
# as hostile input.
#
#   ssh sites "deploy <site> <40-char git sha> <sha256 of tarball>" < site.tar.gz
#   ssh sites "rollback <site>"
#   ssh sites "status"
#
# <site> is one of SITES below. A release is a gzipped tar of the built site
# (index.html at its root). It is checked (size, sha256, no absolute paths, no
# "..", only plain files and directories), unpacked into its own directory,
# then swapped in by renaming one symlink, and served at once by nginx
# (sites.conf). If nginx does not then answer 200 for the site, the previous
# release is put back.
#
# Exit codes: 0 ok · 1 error · 2 new release unhealthy, rolled back · 64 usage
set -euo pipefail
umask 022

# SITES_* overrides exist only for test/run.sh. They are safe in production
# because sshd does not pass client-supplied environment variables.
ROOT="${SITES_ROOT:-/srv/sites}"
HEALTH_BASE="${SITES_HEALTH_BASE:-http://127.0.0.1:8081}"
KEEP_RELEASES=5

# site -> Host header nginx serves it under, and its size cap.
declare -A HOST=([portfolio]=sectionnine.dev [games]=games.sectionnine.dev)
declare -A MAX_BYTES=([portfolio]=$((50 * 1024 * 1024)) [games]=$((400 * 1024 * 1024)))

log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }
die() { log "ERROR: $1" >&2; exit "${2:-1}"; }
usage() { die "usage: deploy <site> <git-sha> <sha256> | rollback <site> | status" 64; }

valid_site() { [[ -n "${1:-}" && -n "${HOST[$1]+x}" ]]; }

# Atomically points $1 (a symlink path) at $2.
relink() {
  local link="$1" target="$2" tmp
  tmp="$(dirname "$link")/.$(basename "$link").tmp"
  ln -sfn "$target" "$tmp"
  mv -Tf "$tmp" "$link"
}

healthy() {
  local site="$1" code
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 -H "Host: ${HOST[$site]}" "$HEALTH_BASE/") || code=000
  [[ "$code" == 200 ]]
}

prune() {
  local dir="$1" keep_current keep_previous d
  keep_current="$(readlink -f "$dir/current" 2>/dev/null || true)"
  keep_previous="$(readlink -f "$dir/previous" 2>/dev/null || true)"
  # Newest first; skip the newest KEEP_RELEASES and anything still linked.
  while IFS= read -r d; do
    [[ "$d" == "$keep_current" || "$d" == "$keep_previous" ]] && continue
    rm -rf -- "$d"
  done < <(find "$dir/releases" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %p\n' | sort -rn | tail -n +"$((KEEP_RELEASES + 1))" | cut -d' ' -f2-)
}

# The tarball's entries: relative, no "..", only files and directories.
check_listing() {
  local tarball="$1" line type name
  while IFS= read -r line; do
    type="${line:0:1}"
    name="${line##* }"
    [[ "$type" == "-" || "$type" == "d" ]] || die "refusing entry of type '$type': $name"
  done < <(tar -tvzf "$tarball")
  while IFS= read -r name; do
    [[ "$name" != /* ]] || die "refusing absolute path: $name"
    [[ "/$name/" != */../* ]] || die "refusing path with ..: $name"
  done < <(tar -tzf "$tarball")
}

deploy() {
  local site="$1" sha="$2" want="$3"
  valid_site "$site" || usage
  [[ "$sha" =~ ^[0-9a-f]{40}$ ]] || usage
  [[ "$want" =~ ^[0-9a-f]{64}$ ]] || usage
  local dir="$ROOT/$site" tmp release
  mkdir -p "$dir/releases"
  tmp="$(mktemp "$dir/.upload.XXXXXX")"
  # shellcheck disable=SC2064 # expand now: $tmp is local and gone by the time EXIT runs
  trap "rm -f -- '$tmp'" EXIT
  head -c "$((MAX_BYTES[$site] + 1))" > "$tmp"
  (( $(stat -c %s "$tmp") <= MAX_BYTES[$site] )) || die "release is over ${MAX_BYTES[$site]} bytes"
  [[ "$(sha256sum "$tmp" | cut -d' ' -f1)" == "$want" ]] || die "sha256 mismatch"
  check_listing "$tmp"

  release="$dir/releases/$sha"
  if [[ -f "$release/index.html" ]]; then
    # A redeploy of a sha we already hold (a re-run job): reuse it, never delete
    # a release that may be the live one.
    log "$site: ${sha::7} is already unpacked; reusing it"
  else
    rm -rf -- "$release.partial" "$release"
    mkdir -p "$release.partial"
    tar -xzf "$tmp" -C "$release.partial" --no-same-owner --no-same-permissions --no-overwrite-dir
    [[ -f "$release.partial/index.html" ]] || { rm -rf -- "$release.partial"; die "release has no index.html"; }
    chmod -R u=rwX,go=rX "$release.partial"
    mv "$release.partial" "$release"
  fi

  local before="" before_previous=""
  [[ -L "$dir/current" ]] && before="$(readlink -f "$dir/current")"
  [[ -L "$dir/previous" ]] && before_previous="$(readlink -f "$dir/previous")"
  if [[ -n "$before" && "$before" != "$release" ]]; then relink "$dir/previous" "$before"; fi
  relink "$dir/current" "$release"
  if healthy "$site"; then
    log "$site: serving ${sha::7}"
    prune "$dir"
    return 0
  fi
  if [[ -n "$before" && "$before" != "$release" ]]; then
    relink "$dir/current" "$before"
    # ...and previous back to what it was, so a later rollback still goes one step back.
    if [[ -n "$before_previous" ]]; then relink "$dir/previous" "$before_previous"; else rm -f -- "$dir/previous"; fi
    log "$site: ${sha::7} did not answer 200; back on $(basename "$before" | cut -c1-7)"
  else
    log "$site: ${sha::7} did not answer 200 and there is no earlier release"
  fi
  exit 2
}

rollback() {
  local site="$1"
  valid_site "$site" || usage
  local dir="$ROOT/$site"
  [[ -L "$dir/previous" ]] || die "$site: no previous release"
  local cur prev
  cur="$(readlink -f "$dir/current")"
  prev="$(readlink -f "$dir/previous")"
  relink "$dir/current" "$prev"
  relink "$dir/previous" "$cur"
  log "$site: rolled back to $(basename "$prev" | cut -c1-7)"
  healthy "$site" || die "$site: not answering 200 after the rollback either" 1
}

status() {
  local site dir
  for site in "${!HOST[@]}"; do
    dir="$ROOT/$site"
    printf '%s current=%s previous=%s health=%s\n' "$site" \
      "$(basename "$(readlink -f "$dir/current" 2>/dev/null || echo none)" | cut -c1-7)" \
      "$(basename "$(readlink -f "$dir/previous" 2>/dev/null || echo none)" | cut -c1-7)" \
      "$(healthy "$site" && echo 200 || echo down)"
  done
}

# Split on whitespace only: read -a does no glob expansion, unlike an unquoted ${...}.
read -r -a args <<<"${SSH_ORIGINAL_COMMAND:-}"
case "${args[0]:-}" in
  deploy)   [[ ${#args[@]} -eq 4 ]] || usage; deploy "${args[1]}" "${args[2]}" "${args[3]}" ;;
  rollback) [[ ${#args[@]} -eq 2 ]] || usage; rollback "${args[1]}" ;;
  status)   [[ ${#args[@]} -eq 1 ]] || usage; status ;;
  *)        usage ;;
esac
