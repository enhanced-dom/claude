#!/usr/bin/env bash
# Installs Node (the higher major of .nvmrc and package.json "engines.node",
# default 24 if neither set) and npm (from "engines.npm", default 12), via the
# nvm baked into the image at build time. Run by postCreateCommand once the
# project is actually mounted at /workspace — package.json isn't available
# any earlier than that.
# No `set -e`/pipefail: nvm's own functions return non-zero as normal
# control flow (e.g. "is this version already installed?"), which set -e
# can't tell apart from a real failure and kills the script before nvm ever
# gets to actually installing anything.
set -u

# shellcheck source=/dev/null
. "$NVM_DIR/nvm.sh"

NVMRC_MAJOR=$([ -f .nvmrc ] && sed -E 's/[^0-9]*([0-9]+).*/\1/' .nvmrc || echo 0)
ENGINES_MAJOR=$(jq -r '.engines.node // "0"' package.json | sed -E 's/[^0-9]*([0-9]+).*/\1/')
NODE_MAJOR=$([ "$NVMRC_MAJOR" -ge "$ENGINES_MAJOR" ] 2>/dev/null && echo "$NVMRC_MAJOR" || echo "$ENGINES_MAJOR")
[ "$NODE_MAJOR" = 0 ] && NODE_MAJOR=24
NPM_MAJOR=$(jq -r '.engines.npm // "12"' package.json | sed -E 's/[^0-9]*([0-9]+).*/\1/')

nvm install "$NODE_MAJOR" || { echo "nvm install $NODE_MAJOR failed" >&2; exit 1; }
nvm alias default "$NODE_MAJOR"
npm install -g "npm@$NPM_MAJOR"
corepack enable

# nvm's PATH change only lives in this script's shell. Symlink into
# /usr/local/bin so node/npm/npx/corepack are visible to every later command
# in postCreateCommand's "&&" chain, which runs in a fresh shell.
ln -sf "$NVM_DIR/versions/node/$(nvm version default)"/bin/* /usr/local/bin/
