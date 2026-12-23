#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
mkdir "$temp/model-demo"
pins=$(node -e 'for (const [repo, sha] of Object.entries(require("./model-lock.json").repos)) console.log(repo+"\t"+sha)')
while IFS=$'\t' read -r repo revision; do
  source="../../../$repo"
  target="$temp/model-demo/$revision"
  mkdir "$target"
  if [[ "$repo" == aspectarus-viewer-3d-model ]]; then
    git -C "$source" archive "$revision" public/manifest.json | tar -x -C "$target" --strip-components=1
    renderer_revision=$(node -p 'require("./model-lock.json").rendererRevision || require("./model-lock.json").viewer.revision')
    git -C "$source" show "$renderer_revision:src/model-viewer.js" > "$temp/model-renderer.js"
  else
    git -C "$source" archive "$revision" docs | tar -x -C "$target" --strip-components=1
  fi
done <<< "$pins"
test -s "$temp/model-renderer.js"
rm -rf public/model-demo
mv "$temp/model-demo" public/model-demo
mv "$temp/model-renderer.js" src/model-renderer.js
