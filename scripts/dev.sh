#!/usr/bin/env bash
# Local development environment for Questline.
# Starts an Anvil node, deploys the contracts, seeds the demo campaigns and runs the front end.
# Stop everything with Ctrl+C.
#
#   scripts/dev.sh            chain, contracts, demo data and front end
#   scripts/dev.sh --no-web   only the chain, contracts and demo data
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RPC_URL="http://127.0.0.1:8545"
# First Anvil account. Anvil unlocks its accounts, so no private key is needed.
DEPLOYER="0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"

export PATH="$HOME/.foundry/bin:$PATH"
for tool in anvil forge cast; do
  command -v "$tool" >/dev/null || { echo "$tool not found. Install Foundry with foundryup." >&2; exit 1; }
done

if cast chain-id --rpc-url "$RPC_URL" >/dev/null 2>&1; then
  echo "Something is already listening on $RPC_URL. Stop it first." >&2
  exit 1
fi

# One block per second keeps the chain clock close to real time, so countdowns in the UI stay accurate.
anvil --block-time 1 --silent &
ANVIL_PID=$!
trap 'kill $ANVIL_PID 2>/dev/null' EXIT

until cast chain-id --rpc-url "$RPC_URL" >/dev/null 2>&1; do sleep 0.2; done
echo "Anvil running on $RPC_URL"

cd "$ROOT/contracts"
forge script script/Deploy.s.sol --rpc-url "$RPC_URL" --unlocked --sender "$DEPLOYER" --broadcast --slow -q
forge script script/Seed.s.sol --rpc-url "$RPC_URL" --unlocked --sender "$DEPLOYER" --broadcast --slow -q
echo "Contracts deployed and demo campaigns created"

if [[ "${1:-}" == "--no-web" ]]; then
  echo "Chain ready. Press Ctrl+C to stop."
  wait "$ANVIL_PID"
else
  cd "$ROOT/frontend"
  [[ -d node_modules ]] || npm install
  npm run dev
fi
