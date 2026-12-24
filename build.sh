#!/usr/bin/env bash
# Assembles index.html from the files in src/. No minification, no third-party tools.
set -euo pipefail
cd "$(dirname "$0")"
THREE=https://cdn.jsdelivr.net/npm/three@0.170.0

# check the syntax before assembling
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
cat src/scene.js src/ui.js > "$tmp/app.mjs"
node --check src/rules.js
node --check "$tmp/app.mjs"

{
  cat src/head.html
  echo '<script>'; cat src/rules.js; echo '</script>'
  echo "<script type=\"importmap\">{\"imports\":{\"three\":\"$THREE/build/three.module.min.js\",\"three/addons/\":\"$THREE/examples/jsm/\"}}</script>"
  echo '<script type="module">'; cat src/scene.js src/ui.js; echo '</script>'
  echo '</body></html>'
} > index.html
echo "index.html: $(wc -c < index.html) bytes"
