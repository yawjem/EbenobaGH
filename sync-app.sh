#!/usr/bin/env bash
# Copies the latest app code from app-src into the runnable app (app-src/ebenoba-app), then checks it.
# Run it from the MAIN project folder in Git Bash:   bash sync-app.sh
set -e
cd "$(dirname "$0")"
if   [ -d app-src/ebenoba-app ]; then APP=app-src/ebenoba-app
elif [ -d ebenoba-app ];         then APP=ebenoba-app
else echo "Cannot find the ebenoba-app folder (looked in app-src/ebenoba-app and ebenoba-app)."; exit 1; fi
echo "Runnable app folder: $APP"
cp -r app-src/app/.    "$APP/app/"
cp -r app-src/src/.    "$APP/src/"
cp -r app-src/assets/. "$APP/assets/"
echo "Copied app, src and assets."
for f in app/login.tsx src/components/Skeleton.tsx src/lib/oauth.ts; do
  [ -f "$APP/$f" ] && echo "OK      $APP/$f" || echo "MISSING $APP/$f"
done
grep -q "Continue with Google" "$APP/app/login.tsx" && echo "OK      Google button is in the app" || echo "PROBLEM Google button NOT found in $APP/app/login.tsx"
echo
echo "Now run:   cd $APP   then   npx expo install expo-linking   then   npx expo start -c"
