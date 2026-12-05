#!/bin/sh
set -eu
plugin_root=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
repo_root=$(CDPATH= cd -- "$plugin_root/../.." && pwd)
server="$plugin_root/server"
npm ci --prefix "$repo_root/mcp-server" --ignore-scripts
npm run build --prefix "$repo_root/mcp-server"
mkdir -p "$server"
cp "$repo_root/mcp-server/package.json" "$repo_root/mcp-server/package-lock.json" "$server/"
cp -R "$repo_root/mcp-server/dist" "$server/"
npm ci --prefix "$server" --omit=dev --ignore-scripts
