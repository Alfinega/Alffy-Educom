#!/usr/bin/env bash
# Installs the test APK on the emulator, signs in, opens the menu with the ☰ button and opens two features.
set -u
out=e2e-out; mkdir -p $out
apk=mobile/android/app/build/outputs/apk/release/app-release.apk
adb reverse tcp:3000 tcp:3000 # the local EDUCOM server
adb logcat -c; adb logcat -v time > "$out/logcat.txt" 2>&1 &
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
  echo "--- what happened to the app"; grep -aiE "alfinega|educom|ActivityTaskManager|ActivityManager|AndroidRuntime|ReactNative|DEBUG|chromium|libc  |FATAL|backpress|KeyEvent" "$out/logcat.txt" | grep -v "gms\|Finsky\|TimedProcessReaper" | tail -150
  echo "--- screen (base64 PNG)"; adb exec-out screencap -p > "$out/fail.png"; python3 -c "import sys" && base64 -w0 "$out/fail.png" | head -c 400000; echo
  echo "--- ui dump"; head -c 3000 "$out/ui.xml"; echo
}
# The emulator's own apps (often Pixel Launcher) sometimes hang and Android covers the screen with
# "... isn't responding". That's not our app: press Wait and carry on.
find() {
  dump
  if grep -q "isn&apos;t responding\|isn't responding" "$out/ui.xml"; then
    if xy=$(python3 .github/e2e/ui.py "$out/ui.xml" '^Wait$'); then echo "note: dismissed a system 'isn't responding' dialog" >&2; adb shell input tap $xy; sleep 2; dump; fi
  fi
  python3 .github/e2e/ui.py "$out/ui.xml" "$1"
}
tap() {
  for i in 1 2 3 4 5 6 7 8 9 10; do
    if xy=$(find "$1"); then adb shell input tap $xy; echo "tapped $1 at $xy"; return 0; fi
    sleep 3
  done
  echo "FAIL: can't find $1. On screen:"; grep -o '\(text\|content-desc\)="[^"]\+"' "$out/ui.xml" | sort -u | head -40; shot "missing"; explain; return 1
}
sleep 15; shot start
front0() { find '^Email$|^Open menu$' >/dev/null || { adb shell monkey -p com.alfinega.educom -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 5; }; }
front0
tap '^Email$' && adb shell input text "$E2E_EMAIL"
tap '^Password$' && adb shell input text "$E2E_PASSWORD"
adb shell input keyevent 66 # Enter signs in
sleep 25; shot signed-in
# The emulator's own apps sometimes push ours to the background. If it's still running, bring it back;
# if it stopped, that's a crash and the test fails.
front() {
  find '^Open menu$|^Sign in$' >/dev/null && return 0
  if adb shell pidof com.alfinega.educom >/dev/null; then
    echo "note: the app was sent to the background by the emulator; bringing it back"
    adb shell monkey -p com.alfinega.educom -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 5
  else echo "FAIL: the app stopped"; explain; exit 1; fi
}
front
find '^Open menu$' >/dev/null || tap '^Sign in$' # in case Enter didn't submit
front; tap '^Open menu$' || exit 1
sleep 2; shot menu-open
# The drawer must be on screen: its "Account and app" item is only there when it slid in.
if find '^Account and app$' >/dev/null; then echo "OK: the menu opened"; else echo "FAIL: the menu button did nothing"; exit 1; fi
adb shell input keyevent 4; sleep 2; shot menu-closed  # Back closes the menu
if find '^Account and app$' >/dev/null; then echo "FAIL: Back didn't close the menu"; exit 1; fi
find '^Open menu$' >/dev/null || { echo "FAIL: Back closed the app instead of the menu"; explain; exit 1; }
echo "OK: Back closed the menu"
tap '^Open menu$' || exit 1; sleep 2
tap '^Notifications' || exit 1; sleep 3; shot notifications
tap '^Open menu$' || exit 1; sleep 2; shot menu-again
tap '^Timetable$|^News$|^Attendance$' || exit 1; sleep 4; shot tab
# Stay a while: the app saves pages for offline use in the background after sign-in; it must keep running.
sleep 60
adb shell pidof com.alfinega.educom >/dev/null || { echo "FAIL: the app stopped while saving pages in the background"; explain; exit 1; }
echo "Android test passed"
