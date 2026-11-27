#!/usr/bin/env bash
# One-time tidy-up + sync. Run from the MAIN project folder in Git Bash:   bash fix-layout.sh
# 1) removes the extra copies that ended up INSIDE app-src by mistake
# 2) copies the latest app code into the runnable app (app-src/ebenoba-app)
set -e
cd "$(dirname "$0")"
[ -d app-src ] && [ -d supabase ] && [ -d web ] || { echo "Run this from the main folder (the one holding app-src, supabase and web)."; exit 1; }
for x in app-src supabase web README.md sync-app.sh .gitignore; do
  if [ -e "app-src/$x" ]; then rm -rf "app-src/$x"; echo "Removed stray app-src/$x"; fi
done
bash sync-app.sh
