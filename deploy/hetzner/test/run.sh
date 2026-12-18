#!/usr/bin/env bash
# Exercises static-deploy.sh without a server: a temp SITES_ROOT, and a tiny
# Python HTTP server standing in for nginx (serves <root>/<site>/current by
# Host header, 404 when there is no index.html). Run: deploy/hetzner/test/run.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
script="$here/../static-deploy.sh"
work="$(mktemp -d)"
port=$((20000 + RANDOM % 20000))
trap 'kill "$server" 2>/dev/null || true; rm -rf "$work"' EXIT

export SITES_ROOT="$work/sites" SITES_HEALTH_BASE="http://127.0.0.1:$port"
mkdir -p "$SITES_ROOT"

python3 - "$SITES_ROOT" "$port" <<'PY' &
import http.server, os, sys
root, port = sys.argv[1], int(sys.argv[2])
hosts = {"sectionnine.dev": "portfolio", "games.sectionnine.dev": "games"}
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        site = hosts.get(self.headers.get("Host", ""))
        page = os.path.join(root, site or "-", "current", "index.html")
        ok = site and os.path.isfile(page) and "BROKEN" not in open(page).read()
        self.send_response(200 if ok else 404); self.end_headers()
    def log_message(self, *a): pass
http.server.HTTPServer(("127.0.0.1", port), H).serve_forever()
PY
server=$!
sleep 0.5

pass=0 fail=0
check() { if eval "$2"; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL: $1"; fi; }
run() { SSH_ORIGINAL_COMMAND="$1" "$script" 2>&1; }
sha() { printf '%040d' "$1"; }
pack() { # <dir> -> tarball path
  local t="$work/$RANDOM.tgz"; tar -czf "$t" -C "$1" .; echo "$t"
}
site_dir() { mkdir -p "$work/src/$1"; printf '%s' "$2" > "$work/src/$1/index.html"; echo "$work/src/$1"; }
deploy() { # <site> <n> <tarball> [sum]
  local sum="${4:-$(sha256sum "$3" | cut -d' ' -f1)}"
  SSH_ORIGINAL_COMMAND="deploy $1 $(sha "$2") $sum" "$script" < "$3" 2>&1
}

t1=$(pack "$(site_dir a '<h1>one</h1>')")
out=$(deploy portfolio 1 "$t1"); code=$?
check "first deploy succeeds" '[[ $code -eq 0 && "$out" == *"serving 0000000"* ]]'
check "current points at the release" '[[ "$(readlink -f "$SITES_ROOT/portfolio/current")" == "$SITES_ROOT/portfolio/releases/$(sha 1)" ]]'

t2=$(pack "$(site_dir b '<h1>two</h1>')")
deploy portfolio 2 "$t2" >/dev/null
check "second deploy moves current and keeps previous" '[[ "$(basename "$(readlink -f "$SITES_ROOT/portfolio/current")")" == "$(sha 2)" && "$(basename "$(readlink -f "$SITES_ROOT/portfolio/previous")")" == "$(sha 1)" ]]'

out=$(deploy portfolio 2 "$t2"); code=$?
check "redeploying the live sha reuses it and keeps current and previous" '[[ $code -eq 0 && "$out" == *"reusing"* && -f "$SITES_ROOT/portfolio/releases/$(sha 2)/index.html" && "$(basename "$(readlink -f "$SITES_ROOT/portfolio/current")")" == "$(sha 2)" && "$(basename "$(readlink -f "$SITES_ROOT/portfolio/previous")")" == "$(sha 1)" ]]'

t3=$(pack "$(site_dir c 'BROKEN')")
set +e; out=$(deploy portfolio 3 "$t3"); code=$?; set -e
check "an unhealthy release exits 2 and rolls back" '[[ $code -eq 2 && "$(basename "$(readlink -f "$SITES_ROOT/portfolio/current")")" == "$(sha 2)" ]]'

set +e; out=$(deploy portfolio 4 "$t1" "$(printf '%064d' 0)"); code=$?; set -e
check "a wrong sha256 is refused" '[[ $code -eq 1 && "$out" == *"sha256 mismatch"* ]]'

mkdir -p "$work/src/noindex"; echo x > "$work/src/noindex/other.html"
set +e; out=$(deploy portfolio 5 "$(pack "$work/src/noindex")"); code=$?; set -e
check "a release without index.html is refused" '[[ $code -eq 1 && "$out" == *"no index.html"* ]]'

mkdir -p "$work/src/link"; echo '<h1>l</h1>' > "$work/src/link/index.html"; ln -s /etc/passwd "$work/src/link/pw"
set +e; out=$(deploy portfolio 6 "$(pack "$work/src/link")"); code=$?; set -e
check "a symlink inside the release is refused" '[[ $code -eq 1 && "$out" == *"type"* ]]'

evil="$work/evil.tgz"; mkdir -p "$work/ev"; echo x > "$work/ev/f"
tar -czf "$evil" -C "$work/ev" --transform 's,^\./f,../escaped,' ./f
set +e; out=$(deploy portfolio 7 "$evil"); code=$?; set -e
check "a .. path is refused" '[[ $code -eq 1 && "$out" == *".."* && ! -e "$SITES_ROOT/escaped" ]]'

set +e; out=$(run "deploy nosuchsite $(sha 8) $(printf '%064d' 0)"); code=$?; set -e
check "an unknown site is a usage error" '[[ $code -eq 64 ]]'
set +e; out=$(run "deploy portfolio * $(printf '%064d' 0)"); code=$?; set -e
check "a glob in the command is not expanded" '[[ $code -eq 64 ]]'
set +e; out=$(run "rm -rf /"); code=$?; set -e
check "any other command is a usage error" '[[ $code -eq 64 ]]'

out=$(run "rollback portfolio")
check "rollback swaps current and previous" '[[ "$(basename "$(readlink -f "$SITES_ROOT/portfolio/current")")" == "$(sha 1)" && "$(basename "$(readlink -f "$SITES_ROOT/portfolio/previous")")" == "$(sha 2)" ]]'

out=$(run "status")
check "status lists both sites" '[[ "$out" == *"portfolio current=0000000"* && "$out" == *"games current=none"* ]]'

for n in 10 11 12 13 14 15 16; do deploy games "$n" "$(pack "$(site_dir g$n "<h1>$n</h1>")")" >/dev/null; sleep 0.05; done
check "old releases are pruned to 5 plus the linked ones" '[[ $(find "$SITES_ROOT/games/releases" -mindepth 1 -maxdepth 1 -type d | wc -l) -le 6 ]]'

echo "$pass passed, $fail failed"
[[ $fail -eq 0 ]]
