#!/bin/bash
set -eu
here="$PWD"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
g++ -O3 qa/offline/render.cpp -l:libEGL.so.1 -l:libGL.so.1 -o "$tmp/bg-render"
for root in "${1:?Supply clean V6.1.1 root}" "$here"; do
 mkdir -p "$tmp/sandbox/tests"
 cp -R "$root/client" "$tmp/sandbox/"
 sed 's/player,anim,builder,cache}/player,anim,builder}/' tests/scene.mjs > "$tmp/sandbox/tests/scene.mjs"
 if [[ "$root" == "$here" ]]; then cp tests/scene.mjs "$tmp/sandbox/tests/scene.mjs"; fi
 (cd "$tmp/sandbox"
 node tests/scene.mjs "file://$here/qa/offline/export.mjs"
 "$tmp/bg-render" 1280 720 100)
 rm -r "$tmp/sandbox"
done
