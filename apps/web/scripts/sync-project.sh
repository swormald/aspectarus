#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
mkdir -p "$temp/projects"
while IFS=$'\t' read -r repo revision; do
  source="../../../$repo"
  target="$temp/projects/$revision"
  mkdir "$target"
  if [[ "$repo" == aspectarus-viewer-3d-globe ]]; then
    git -C "$source" archive "$revision" public/manifest.json | tar -x -C "$target" --strip-components=1
    mkdir "$temp/viewer"
    viewer_revision=$(node -p 'require("./project-lock.json").live?.rendererRevision || require("./project-lock.json").live?.viewerRevision || require("./project-lock.json").viewer.revision')
    git -C "$source" archive "$viewer_revision" src | tar -x -C "$temp/viewer" --strip-components=1
    rm "$temp/viewer/demo.js" "$temp/viewer/style.css"
  else
    git -C "$source" archive "$revision" docs | tar -x -C "$target" --strip-components=1
  fi
done < <(node -e 'for (const [repo, sha] of Object.entries(require("./project-lock.json").repos)) console.log(repo+"\t"+sha)')
test -f "$temp/viewer/viewer.js"
rm -rf public/projects src/viewer
mv "$temp/projects" public/projects
mv "$temp/viewer" src/viewer
