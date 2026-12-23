#!/usr/bin/env bash
# Tests for scripts/check-federation-base.sh. No network: the "generator" is a
# temp directory passed as GENERATOR_DIR. Run with:
#   bash scripts/test-check-federation-base.sh
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
check="$here/check-federation-base.sh"
work="$(mktemp -d "${TMPDIR:-/tmp}/federation-base-test.XXXXXX")"
trap 'rm -rf "$work"' EXIT

pass=0
fail=0
ok() { pass=$((pass + 1)); echo "ok   $*"; }
bad() { fail=$((fail + 1)); echo "FAIL $*"; }

arch="$work/gen/templates/archetypes/angular-mfe"
mkdir -p "$arch"
cat > "$arch/_identity.env" <<'ENV'
# comment line
HOST_NAME="hugmesh-host"
APP_SLUG="login"
ENV
printf "const a = '{{HOST_NAME}}';\n// {{HOST_NAME}} again, & / \\\\ kept\n" > "$arch/federation-base.js.hbs"
printf "const a = 'hugmesh-host';\n// hugmesh-host again, & / \\\\ kept\n" > "$work/match.js"
printf "const a = 'other-host';\n// hugmesh-host again, & / \\\\ kept\n" > "$work/drift.js"

run() { # run FILE [ARGS...] -> exit code
  local f="$1"; shift
  local rc=0
  GENERATOR_DIR="$work/gen" FEDERATION_BASE="$f" bash "$check" "$@" >"$work/out" 2>&1 || rc=$?
  echo "$rc"
}

[ "$(run "$work/match.js")" = 0 ] && ok "a matching copy passes" || bad "a matching copy passes: $(cat "$work/out")"
[ "$(run "$work/drift.js")" = 1 ] && ok "a drifted copy fails" || bad "a drifted copy fails: $(cat "$work/out")"
grep -q "other-host" "$work/out" && ok "the failure shows the diff" || bad "the failure shows the diff"

cp "$work/drift.js" "$work/update.js"
[ "$(run "$work/update.js" --update)" = 0 ] && cmp -s "$work/update.js" "$work/match.js" \
  && ok "--update writes the fleet copy" || bad "--update writes the fleet copy"

printf "x = '{{UNSET_TOKEN}}';\n" > "$arch/federation-base.js.hbs"
[ "$(run "$work/match.js")" = 2 ] && ok "a token _identity.env does not set is an error" \
  || bad "a token _identity.env does not set is an error: $(cat "$work/out")"

rm "$arch/federation-base.js.hbs"
[ "$(run "$work/match.js")" = 2 ] && ok "a missing template is an error" || bad "a missing template is an error"

echo "$pass passed, $fail failed"
[ "$fail" = 0 ]
