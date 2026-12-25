#!/usr/bin/env bash
# Assembles index.html from the files in src/. No minification, no third-party tools.
set -euo pipefail
cd "$(dirname "$0")"
THREE=https://cdn.jsdelivr.net/npm/three@0.170.0

# check the syntax before assembling
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
version=$(node -p "require('./package.json').version")
cat src/scene.js src/raider.js src/net.js src/ui.js | sed "s/__VERSION__/$version/" > "$tmp/app.mjs"
node --check src/rules.js
node --check src/quality.js
node --check "$tmp/app.mjs"

{
  cat src/head.html
  echo '<script>'; cat src/rules.js src/quality.js; echo '</script>'
  echo "<script type=\"importmap\">{\"imports\":{\"three\":\"$THREE/build/three.module.min.js\",\"three/addons/\":\"$THREE/examples/jsm/\"}}</script>"
  echo '<script type="module">'; cat "$tmp/app.mjs"; echo '</script>'
  echo '</body></html>'
} > index.html
echo "index.html: version $version, $(wc -c < index.html) bytes"
