#!/usr/bin/env bash
# Export the registered globe viewer source from the sibling checkout into src/viewer.
set -euo pipefail
cd "$(dirname "$0")/.."

source="../../../aspectarus-viewer-3d-globe"
revision=$(node -p 'const l = require("./project-lock.json"); l.live?.rendererRevision || l.live?.viewerRevision || l.viewer.revision')
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
git -C "$source" archive "$revision" src | tar -x -C "$temp" --strip-components=1
rm "$temp/demo.js" "$temp/style.css"
test -f "$temp/viewer.js"
rm -rf src/viewer
mv "$temp" src/viewer
