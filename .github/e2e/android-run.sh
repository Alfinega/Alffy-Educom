#!/usr/bin/env bash
# Installs the test APK on the emulator, signs in, opens the menu with the ☰ button and opens two features.
set -u
out=e2e-out; mkdir -p $out
apk=mobile/android/app/build/outputs/apk/release/app-release.apk
adb reverse tcp:3000 tcp:3000 # the local EDUCOM server
adb install -r "$apk"
adb shell monkey -p com.alfinega.educom -c android.intent.category.LAUNCHER 1 >/dev/null
n=0
shot() { n=$((n+1)); adb exec-out screencap -p > "$out/$n-$1.png"; }
dump() {
  adb shell rm -f /sdcard/ui.xml
  r=$(adb shell uiautomator dump /sdcard/ui.xml 2>&1)
  adb pull /sdcard/ui.xml "$out/ui.xml" >/dev/null 2>&1 || { echo "(ui dump failed: $r)"; : > "$out/ui.xml"; }
  cp "$out/ui.xml" "$out/ui-$n.xml"
}
# On a failure: what the app logged, and a small picture of the screen in the log (artifacts aren't always readable).
explain() {
  echo "--- app log"; adb logcat -d -s ReactNativeJS:V ReactNative:W AndroidRuntime:E | tail -40
  echo "--- crashes"; adb logcat -d -b crash | tail -80
  echo "--- errors"; adb logcat -d '*:E' | grep -v "chatty\|GoogleApiManager\|Finsky\|gms" | tail -60
  echo "--- screen (base64 PNG)"; adb exec-out screencap -p > "$out/fail.png"; python3 -c "import sys" && base64 -w0 "$out/fail.png" | head -c 400000; echo
  echo "--- ui dump"; head -c 3000 "$out/ui.xml"; echo
}
find() { dump; python3 .github/e2e/ui.py "$out/ui.xml" "$1"; }
tap() {
  for i in 1 2 3 4 5 6 7 8 9 10; do
    if xy=$(find "$1"); then adb shell input tap $xy; echo "tapped $1 at $xy"; return 0; fi
    sleep 3
  done
  echo "FAIL: can't find $1. On screen:"; grep -o '\(text\|content-desc\)="[^"]\+"' "$out/ui.xml" | sort -u | head -40; shot "missing"; explain; return 1
}
sleep 15; shot start
tap '^Email$' && adb shell input text "$E2E_EMAIL"
tap '^Password$' && adb shell input text "$E2E_PASSWORD"
adb shell input keyevent 66 # Enter signs in
sleep 25; shot signed-in
find '^Open menu$' >/dev/null || tap '^Sign in$' # in case Enter didn't submit
tap '^Open menu$' || exit 1
sleep 2; shot menu-open
# The drawer must be on screen: its "Account and app" item is only there when it slid in.
if find '^Account and app$' >/dev/null; then echo "OK: the menu opened"; else echo "FAIL: the menu button did nothing"; exit 1; fi
adb shell input keyevent 4; sleep 2; shot menu-closed  # Back closes the menu
if find '^Account and app$' >/dev/null; then echo "FAIL: the menu didn't close"; exit 1; fi
tap '^Open menu$'; sleep 2
tap '^Notifications' && sleep 3 && shot notifications
tap '^Open menu$'; sleep 2; shot menu-again
tap '^Timetable$|^News$|^Attendance$' && sleep 4 && shot tab
echo "Android test passed"
