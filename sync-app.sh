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
[ -f app-src/eas.json ] && [ ! -f "$APP/eas.json" ] && cp app-src/eas.json "$APP/eas.json" && echo "Added eas.json (APK build settings)."
echo "Copied app, src and assets."
for f in app/login.tsx src/components/Skeleton.tsx src/lib/oauth.ts; do
  [ -f "$APP/$f" ] && echo "OK      $APP/$f" || echo "MISSING $APP/$f"
done
grep -q "Continue with Google" "$APP/app/login.tsx" && echo "OK      Google button is in the app" || echo "PROBLEM Google button NOT found in $APP/app/login.tsx"
# Update 6 uses the Poppins and Inter fonts: the app will not start without these packages.
if ! grep -q '"@expo-google-fonts/poppins"' "$APP/package.json"; then
  echo
  echo "!! One-time install needed (fonts). Run:   cd $APP   then   npx expo install expo-font @expo-google-fonts/inter @expo-google-fonts/poppins"
fi
echo
if ! grep -q '"react-native-webview"' "$APP/package.json" || ! grep -q '"expo-location"' "$APP/package.json"; then
  echo
  echo "!! One-time install needed (map pin for addresses). Run:   cd $APP   then   npx expo install react-native-webview expo-location"
  echo "   Also copy app-src/app.json over $APP/app.json (it adds the location permission text), then make a new app build."
fi
if ! grep -q '"expo-print"' "$APP/package.json" || ! grep -q '"expo-sharing"' "$APP/package.json"; then
  echo
  echo "!! One-time install needed (packing slips: print and PDF). Run:   cd $APP   then   npx expo install expo-print expo-sharing   (then make a new app build)"
fi
echo "Now run:   cd $APP   then   npx expo install expo-linking   then   npx expo start -c"
