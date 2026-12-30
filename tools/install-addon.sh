#!/bin/sh
# Copies the addon to WoW on another Mac (the server runs on one machine, the game on another), e.g.
#   COMPANION_MAC=my-macbook tools/install-addon.sh
# Same machine? Use `node companion.mjs install-addon` instead.
# The remote path keeps backslashed spaces: openrsync has no --protect-args and the remote shell would split it.
set -e
: "${COMPANION_MAC:?set COMPANION_MAC to the Mac that runs WoW}"
rsync -a --delete "$(dirname "$0")/../addon/Altstar/" "$COMPANION_MAC:/Applications/World\ of\ Warcraft/_retail_/Interface/AddOns/Altstar/"
rsync -a --delete "$(dirname "$0")/../addon/Companion/" "$COMPANION_MAC:/Applications/World\ of\ Warcraft/_retail_/Interface/AddOns/Companion/" # the stub that hands over old saves
echo "altstar addon copied to $COMPANION_MAC."
echo
echo "In the game:"
echo "  1. First install only: log out to the character screen and back in (a new addon folder is not seen by /reload)."
echo "     Updates: /reload is enough."
echo "  2. /altstar snap     takes the snapshot now"
echo "  3. /altstar save     writes it to disk (reloads the UI)"
