#!/usr/bin/env bash
# Checks that federation-base.js matches the fleet copy (issue #26).
#
# federation-base.js is meant to be byte-identical in the host and every
# HugMesh remote, so a change to the shared deps or the RxJS skip list lands
# everywhere at once. The fleet copy is hugmesh-generator's angular-mfe
# archetype template, templates/archetypes/angular-mfe/federation-base.js.hbs,
# rendered with the archetype's own identity values (_identity.env, today only
# HOST_NAME). That is the same render the generator's
# scripts/validate-repo-templates.sh compares against.
#
# Where the template comes from, first match wins:
#   GENERATOR_DIR=<path>   a checkout of hugmesh-generator
#   ../hugmesh-generator   a sibling checkout, if it has the template
#   otherwise              a shallow sparse clone of GENERATOR_URL at GENERATOR_REF
#                          (defaults: https://github.com/hugmesh/hugmesh-generator, main)
#
# Usage:
#   scripts/check-federation-base.sh            exit 1 and print a diff on drift
#   scripts/check-federation-base.sh --update   overwrite federation-base.js with the fleet copy
#
# Needs bash, git, perl and diff. Tested by scripts/test-check-federation-base.sh.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/.." && pwd)"
local_copy="${FEDERATION_BASE:-$root/federation-base.js}"
archetype_rel="templates/archetypes/angular-mfe"
GENERATOR_URL="${GENERATOR_URL:-https://github.com/hugmesh/hugmesh-generator}"
GENERATOR_REF="${GENERATOR_REF:-main}"

update=0
case "${1:-}" in
  '') ;;
  --update) update=1 ;;
  *) echo "usage: $0 [--update]" >&2; exit 2 ;;
esac

work="$(mktemp -d "${TMPDIR:-/tmp}/federation-base-check.XXXXXX")"
trap 'rm -rf "$work"' EXIT

gen=""
if [ -n "${GENERATOR_DIR:-}" ]; then
  gen="$GENERATOR_DIR"
elif [ -f "$root/../hugmesh-generator/$archetype_rel/federation-base.js.hbs" ]; then
  gen="$root/../hugmesh-generator"
else
  echo "[federation-base] fetching $archetype_rel from $GENERATOR_URL ($GENERATOR_REF)" >&2
  git clone -q --depth 1 --filter=blob:none --sparse --branch "$GENERATOR_REF" \
    "$GENERATOR_URL" "$work/generator"
  git -C "$work/generator" sparse-checkout set --no-cone "/$archetype_rel/"
  gen="$work/generator"
fi

template="$gen/$archetype_rel/federation-base.js.hbs"
identity="$gen/$archetype_rel/_identity.env"
for f in "$template" "$identity"; do
  if [ ! -f "$f" ]; then
    echo "::error::fleet copy not found: $f" >&2
    exit 2
  fi
done

# Render: replace each {{KEY}} with the value _identity.env gives it.
rendered="$work/federation-base.js"
cp "$template" "$rendered"
while IFS= read -r line; do
  case "$line" in ''|'#'*) continue ;; esac
  key="${line%%=*}"
  value="${line#*=}"
  value="${value#\"}"; value="${value%\"}"
  if ! [[ "$key" =~ ^[A-Z][A-Z0-9_]*$ ]]; then
    echo "::error::unexpected line in $identity: $line" >&2
    exit 2
  fi
  KEY="{{$key}}" VALUE="$value" perl -0pi -e 's/\Q$ENV{KEY}\E/$ENV{VALUE}/g' "$rendered"
done < "$identity"
if grep -n '{{' "$rendered" >&2; then
  echo "::error::the fleet template still has a {{TOKEN}} that _identity.env does not set" >&2
  exit 2
fi

if [ "$update" = 1 ]; then
  cp "$rendered" "$local_copy"
  echo "[federation-base] wrote the fleet copy to $local_copy"
  exit 0
fi

if diff -u --label "fleet: $archetype_rel/federation-base.js.hbs" --label "${local_copy#"$root/"}" \
     "$rendered" "$local_copy"; then
  echo "[federation-base] OK: federation-base.js matches the fleet copy"
else
  echo "::error::federation-base.js differs from the fleet copy (diff above)." >&2
  echo "If the fleet copy is right, run scripts/check-federation-base.sh --update." >&2
  echo "If this repo's change is right, change the generator's template first." >&2
  exit 1
fi
