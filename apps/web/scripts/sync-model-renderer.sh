#!/usr/bin/env bash
# Export the registered model renderer from the sibling checkout into src/model-renderer.js.
set -euo pipefail
cd "$(dirname "$0")/.."

source="../../../aspectarus-viewer-3d-model"
revision=$(node -p 'const l = require("./model-lock.json"); l.rendererRevision || l.viewer.revision')
git -C "$source" show "$revision:src/model-viewer.js" > src/model-renderer.js.tmp
test -s src/model-renderer.js.tmp
mv src/model-renderer.js.tmp src/model-renderer.js
