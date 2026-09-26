#!/bin/sh
cd "$(dirname "$0")" || exit 1
if command -v node >/dev/null 2>&1; then
  node server.mjs 8793
else
  python3 -m http.server 8793 --bind 127.0.0.1
fi
