#!/bin/sh
set -eu

# Zero-dependency build: copy the server, page and runtime launcher into dist/.
mkdir -p dist
cp server.js index.html dist/
cp run.sh dist/
chmod 755 dist/run.sh
