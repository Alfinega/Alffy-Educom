#!/usr/bin/env bash
# Installs the test APK on the emulator, signs in, opens the menu with the ☰ button and opens two features.
set -u
out=e2e-out; mkdir -p $out
apk=mobile/android/app/build/outputs/apk/release/app-release.apk
adb root >/dev/null 2>&1; sleep 3; adb wait-for-device # root first: it restarts adb, which would drop the port below
adb reverse tcp:3000 tcp:3000 # the local EDUCOM server
adb logcat -c; adb logcat -v time > "$out/logcat.txt" 2>&1 &
adb install -r "$apk"
echo "--- what in the APK mentions fonts"
for f in $(unzip -Z1 "$apk" | grep -E '^classes[0-9]*\.dex$'); do unzip -p "$apk" "$f" | strings -n 6 | grep -iE "gms\.fonts|FontsContract|FontRequest|EmojiCompat|emoji2" | sort -u | head -20 | sed "s/^/$f: /"; done
aapt2=$(ls $ANDROID_HOME/build-tools/*/aapt2 | tail -1); $aapt2 dump xmltree --file AndroidManifest.xml "$apk" | grep -iE "provider|startup|emoji|meta-data" -A3 | grep -E "name|authorities|value" | head -30
$aapt2 dump resources "$apk" | grep -iE "font_certs|fontProvider|com_google_android_gms_fonts|preloaded_fonts" | head -10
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
  echo "--- why Android says the app ended"; adb shell dumpsys activity exit-info com.alfinega.educom | head -60
  echo "--- the app's own log lines"; p=$(cat "$out/pid" 2>/dev/null); grep -aE " ${p:-none} |alfinega|educom|ActivityTaskManager" "$out/logcat.txt" | grep -v "uiautomator\|Slow operation" | tail -120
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
# Types into a field and checks it took (the emulator sometimes drops keystrokes while it is busy).
fill() { # label value shown
  for t in 1 2 3 4; do
    tap "$1" >/dev/null || return 1; sleep 1
    adb shell input keyevent KEYCODE_MOVE_END; for k in $(seq 1 40); do adb shell input keyevent KEYCODE_DEL; done 2>/dev/null
    adb shell input text "$2"; sleep 1; dump
    if grep -q "text=\"$3\"" "$out/ui.xml"; then echo "typed into $1"; return 0; fi
    echo "note: $1 didn't take the text, typing again"
  done
  echo "FAIL: couldn't type into $1"; return 1
}

# The emulator's Google Play Services updates itself in the first minutes and restarts. Android then also
# stops every app tied to its font service (any app with a WebView): "DEPENDENCY DIED". That is the emulator,
# not EDUCOM, so the test starts the app again (up to 3 times) when that is the reason.
gms_died() { adb shell dumpsys activity exit-info com.alfinega.educom | grep -m1 -A1 "process=com.alfinega.educom " | grep -q "dying proc com.google.android.gms"; }
launch() { adb shell monkey -p com.alfinega.educom -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 12; adb shell pidof com.alfinega.educom > "$out/pid"; }
dots=$(printf '%*s' ${#E2E_PASSWORD} '' | sed 's/ /•/g')
# 0 = passed, 1 = failed, 2 = stopped by Play Services restarting
flow() {
  find '^Email$|^Open menu$' >/dev/null || { launch; }
  if find '^Email$' >/dev/null; then
    fill '^Email$' "$E2E_EMAIL" "$E2E_EMAIL" || return 1
    fill '^Password$' "$E2E_PASSWORD" "$dots" || return 1
    adb shell input keyevent 66; sleep 25; shot signed-in
  fi
  adb shell pidof com.alfinega.educom >/dev/null || return 3
  find '^Open menu$' >/dev/null || { adb shell monkey -p com.alfinega.educom -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 5; }
  tap '^Open menu$' >/dev/null || return 3; sleep 2
  tap '^Account and app$' >/dev/null || return 3; sleep 3
  adb logcat -c
  tap '^Account and security$' >/dev/null || return 3
  echo "opened the camera test page (what a live lesson does at the start)"
  for i in $(seq 1 20); do
    sleep 3
    adb shell pidof com.alfinega.educom >/dev/null || return 3
    dump
    if xy=$(python3 .github/e2e/ui.py "$out/ui.xml" '^While using the app$|^Only this time$|^Allow$'); then echo "permission dialog: allowing"; adb shell input tap $xy; continue; fi
    st=$(grep -o 'gum: [^"]*' "$out/ui.xml" | head -1); echo "page says: $st"
    case "$st" in *"ok, sending"*|*error*) break;; esac
  done
  sleep 20
  adb shell pidof com.alfinega.educom >/dev/null || return 3
  shot end
  echo "--- page"; grep -o 'gum: [^"]*' "$out/ui.xml" | head -2
  case "$(grep -o 'gum: [^"]*' "$out/ui.xml" | head -1)" in *"ok, sending"*) return 0;; *) echo "FAIL: the camera page didn't start: $(grep -o 'gum: [^"]*' "$out/ui.xml" | head -1)"; return 1;; esac
}
sleep 15; shot start
for attempt in 1 2 3 4; do
  flow; r=$?
  [ $r = 3 ] && ! adb shell pidof com.alfinega.educom >/dev/null && gms_died && { echo "note: attempt $attempt: the emulator's Play Services restarted and Android stopped the app with it; starting again"; launch; continue; }
  [ $r = 3 ] && { adb shell pidof com.alfinega.educom >/dev/null && echo "FAIL: a screen was missing" || { echo "FAIL: the app closed by itself"; adb logcat -d -b crash | tail -120; }; explain; exit 1; }
  [ $r = 0 ] && { echo "--- webview/permission log"; adb logcat -d | grep -aiE "gum\]|Permission|FATAL|AndroidRuntime" | tail -40; echo "camera test finished without a crash"; exit 0; }
  explain; exit 1
done
echo "FAIL: Play Services kept restarting; no clean run"; exit 1
