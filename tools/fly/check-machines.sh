#!/usr/bin/env bash
# Fails unless the Fly app runs exactly one machine (README, "Server → Fly.io"; ADR 0051).
#
# Rooms, matches and the relay live in one process's memory, and every player's UDP reaches the app's one dedicated
# IPv4: with a second machine, two players of a room can land on different machines, and a player's UDP can reach a
# machine that does not know them. Fly's deploy on push creates two machines for a new app (high availability), as it
# did on 2026-12-06; `fly scale count 1 -a <app>` puts it back.
#
# Needs FLY_API_TOKEN: a read-only token (`fly tokens create readonly`), with or without its "FlyV1 " prefix.
# Run by .github/workflows/fly-machines.yml; by hand: FLY_API_TOKEN=... tools/fly/check-machines.sh
set -euo pipefail

cd "$(dirname "$0")/../.."
app="$(sed -n 's/^app *= *"\(.*\)"/\1/p' fly.toml)"
[ -n "$app" ] || { echo "::error::no app name in fly.toml"; exit 1; }

if [ -z "${FLY_API_TOKEN:-}" ]; then
  echo "::error::FLY_API_TOKEN is not set: add a read-only Fly token (fly tokens create readonly) as a repository secret"
  exit 1
fi
# A token from `fly tokens create` (a macaroon, fm1_/fm2_) goes under the FlyV1 scheme, printed with it or not; a
# personal token from `fly auth token` goes under Bearer.
case "$FLY_API_TOKEN" in
  FlyV1\ *) auth="$FLY_API_TOKEN" ;;
  fm1_* | fm2_*) auth="FlyV1 $FLY_API_TOKEN" ;;
  *) auth="Bearer $FLY_API_TOKEN" ;;
esac

# The GraphQL API lists destroyed machines too, for a while: only the others count.
response="$(curl -sS --fail-with-body --max-time 30 https://api.fly.io/graphql \
  -H "Authorization: $auth" -H 'Content-Type: application/json' \
  -d "{\"query\":\"{ app(name: \\\"$app\\\") { machines { nodes { id state region } } } }\"}")"

if ! jq -e '.data.app.machines.nodes' >/dev/null <<<"$response"; then
  echo "::error::Fly did not list the machines of $app: $(jq -c '.errors // .' <<<"$response")"
  exit 1
fi

machines="$(jq -r '.data.app.machines.nodes[] | select(.state != "destroyed" and .state != "destroying") | "\(.id) \(.state) \(.region)"' <<<"$response")"
count="$(grep -c . <<<"$machines" || true)"

echo "Machines of $app:"
echo "${machines:-  (none)}"

if [ "$count" -ne 1 ]; then
  echo "::error::$app runs $count machines, not 1. Rooms and UDP need one machine: fly scale count 1 -a $app"
  exit 1
fi
echo "OK: one machine"
