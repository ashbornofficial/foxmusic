#!/bin/bash
# Builds Fox Music for macOS (Intel and Apple Silicon): a .dmg and a .zip for each, in ./release
# Run on a Mac, from anywhere:   bash tools/build-mac.sh
set -e
cd "$(dirname "$0")/.."

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Get the LTS version from https://nodejs.org , install it, then run this again."
  exit 1
fi
echo "Node $(node -v), npm $(npm -v)"

# no Apple developer certificate: build an unsigned app, and do not wait for a keychain prompt
export CSC_IDENTITY_AUTO_DISCOVERY=false

echo "1/3  Installing packages (a few minutes the first time)..."
npm install --no-audit --no-fund

echo "2/3  Building the app..."
npx vite build

echo "3/3  Making the macOS installers..."
npx electron-builder --mac --publish never

echo
echo "Done. Your files:"
ls -lh release/*.dmg release/*.zip
open release
