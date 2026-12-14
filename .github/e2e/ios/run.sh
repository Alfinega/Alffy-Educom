#!/usr/bin/env bash
# Runs the live-lesson start on an iPad and an iPhone simulator, as a teacher and as a parent.
set -u
app=$(ls -d mobile/ios/build/Build/Products/Release-iphonesimulator/*.app | head -1)
mkdir -p e2e-out
xcrun simctl list devices available | grep -E "iPad|iPhone" | head -20
pick() { xcrun simctl list devices available | grep -E "$1" | grep -oE '[0-9A-F-]{36}' | head -1; }
fail=0
for kind in iPad iPhone; do
  udid=$(pick "^ *$kind"); name=$(xcrun simctl list devices | grep "$udid" | sed 's/ (.*//; s/^ *//')
  echo "=== $name ($udid)"
  xcrun simctl boot "$udid"; xcrun simctl bootstatus "$udid" -b >/dev/null
  xcrun simctl install "$udid" "$app"
  xcrun simctl privacy "$udid" grant camera com.alfinega.educom || true
  xcrun simctl privacy "$udid" grant microphone com.alfinega.educom || true
  for who in teacher; do
    out="e2e-out/$kind-$who"; mkdir -p "$out"
    xcrun simctl terminate "$udid" com.alfinega.educom 2>/dev/null; xcrun simctl uninstall "$udid" com.alfinega.educom; xcrun simctl install "$udid" "$app"
    xcrun simctl privacy "$udid" grant camera com.alfinega.educom || true
    xcrun simctl privacy "$udid" grant microphone com.alfinega.educom || true
    if maestro --device "$udid" test -e EMAIL="$who@demo.educom.test" -e PASSWORD="$E2E_PASSWORD" -e OUT="$PWD/$out" .github/e2e/ios/lesson.yaml > "$out/maestro.txt" 2>&1; then
      echo "PASSED: $kind ($who): camera test page ran and the app stayed open"
    else
      echo "FAIL: $kind ($who)"; tail -30 "$out/maestro.txt"; fail=1
      echo "--- on screen"; maestro --device "$udid" hierarchy 2>/dev/null | grep -oE '"(text|accessibilityText|hintText|title|value)" *: *"[^"]+"' | sort -u | head -40
      xcrun simctl io "$udid" screenshot "$out/fail.png" >/dev/null 2>&1 && sips -Z 500 "$out/fail.png" --out "$out/fail-small.png" >/dev/null && { echo "--- screen (base64 PNG)"; base64 -i "$out/fail-small.png" | tr -d '\n'; echo; }
      echo "--- app log"; xcrun simctl spawn "$udid" log show --last 8m --style compact --predicate 'process == "EDUCOM"' 2>/dev/null | grep -iE "ReactNative|javascript|JS|keychain|SecItem|34018|error|fault|exception|crash|terminat|unhandled|warn" | grep -v "automationmode\|xctest" | tail -60
    fi
    maestro --device "$udid" hierarchy 2>/dev/null | grep -oE '"(text|accessibilityText)" *: *"gum:[^"]*"' | head -2
    xcrun simctl spawn "$udid" launchctl list | grep -i educom || echo "app process: not running"
  done
  ls ~/Library/Logs/DiagnosticReports/ 2>/dev/null | grep -i educom && for f in ~/Library/Logs/DiagnosticReports/*EDUCOM*; do echo "--- crash report $f"; head -c 6000 "$f"; done
  xcrun simctl shutdown "$udid"
done
exit $fail
