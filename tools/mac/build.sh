#!/bin/zsh
# Builds Marea.app, a self-contained Mac app, from the game's files.  Usage: tools/mac/build.sh [output.app]
set -e
HERE="${0:A:h}"; GAME="${HERE:h:h}"; OUT="${1:-$GAME/Marea.app}"; TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
A="$TMP/Marea.app/Contents"; mkdir -p "$A/MacOS" "$A/Resources/game/assets"
swiftc -O -swift-version 5 -target arm64-apple-macosx15.0 ${=MAREA_FLAGS} "$HERE/main.swift" ${=MAREA_EXTRA} -o "$A/MacOS/Marea"
cp -R "$GAME/index.html" "$GAME/css" "$GAME/js" "$GAME/vendor" "$GAME/CREDITS.md" "$A/Resources/game/"
cp -R "$GAME/assets/models" "$GAME/assets/tex.pack.bin" "$A/Resources/game/assets/"
cp "$HERE/Marea.icns" "$A/Resources/"
cat > "$A/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Marea</string>
<key>CFBundleDisplayName</key><string>Marea</string>
<key>CFBundleIdentifier</key><string>${MAREA_ID:-game.marea.mac}</string>
<key>CFBundleExecutable</key><string>Marea</string>
<key>CFBundleIconFile</key><string>Marea</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>CFBundleVersion</key><string>1</string>
<key>LSMinimumSystemVersion</key><string>15.0</string>
<key>LSApplicationCategoryType</key><string>public.app-category.racing-games</string>
<key>LSSupportsGameMode</key><true/>
<key>GCSupportsGameMode</key><true/>
<key>NSHighResolutionCapable</key><true/>
<key>NSPrincipalClass</key><string>NSApplication</string>
</dict></plist>
P
codesign --force --sign - "$TMP/Marea.app" 2>/dev/null
rm -rf "$OUT"; ditto "$TMP/Marea.app" "$OUT"; echo "Built $OUT ($(du -sh "$OUT" | cut -f1))"
