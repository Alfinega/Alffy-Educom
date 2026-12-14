#!/usr/bin/env bash
# Installs the test APK on the emulator, signs in, opens the menu with the ☰ button and opens two features.
set -u
out=e2e-out; mkdir -p $out
apk=mobile/android/app/build/outputs/apk/release/app-release.apk
adb root >/dev/null 2>&1; sleep 3; adb wait-for-device # root first: it restarts adb, which would drop the port below
adb reverse tcp:3000 tcp:3000 # the local EDUCOM server
adb logcat -c; adb logcat -v time > "$out/logcat.txt" 2>&1 &
adb install -r "$apk"
echo "--- what in the APK mentions Play Services fonts"
for f in $(unzip -Z1 "$apk" | grep -E '^classes[0-9]*\.dex$'); do unzip -p "$apk" "$f" | strings -n 6 | grep -iE "gms\.fonts|FontsContract|FontRequest|EmojiCompat|emoji2" | sort -u | head -20 | sed "s/^/$f: /"; done
aapt2=$(ls $ANDROID_HOME/build-tools/*/aapt2 | tail -1); $aapt2 dump xmltree --file AndroidManifest.xml "$apk" | grep -iE "provider|startup|emoji|meta-data" -A3 | grep -E "name|authorities|value" | head -30
$aapt2 dump resources "$apk" | grep -iE "font_certs|fontProvider|com_google_android_gms_fonts|preloaded_fonts" | head -10
# Which content providers the app's process is tied to (a provider's process dying takes the app down with it).
deps() { echo "--- providers the app depends on ($1)"; adb shell dumpsys activity processes com.alfinega.educom | grep -iE -A2 "provider|conProv|Connection" | head -30; adb shell dumpsys activity providers com.google.android.gms/.fonts.provider.FontsProvider | head -40; }
# Play Services restarting (it updates itself, or crashes) must not take EDUCOM down with it.
gms_restart() {
  g=$(adb shell pidof com.google.android.gms.persistent); echo "restarting Play Services (pid $g) $1"
  [ -n "$g" ] && adb shell kill -9 $g; sleep 8
  if adb shell pidof com.alfinega.educom >/dev/null; then echo "app survived the Play Services restart $1"; else echo "FAIL: the app died with Play Services $1"; explain; exit 1; fi
}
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
sleep 15; shot start
adb shell pidof com.alfinega.educom > "$out/pid"
front0() { find '^Email$|^Open menu$' >/dev/null || { adb shell monkey -p com.alfinega.educom -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 5; }; }
front0
deps "before sign-in"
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
dots=$(printf '%*s' ${#E2E_PASSWORD} '' | sed 's/ /•/g')
fill '^Email$' "$E2E_EMAIL" "$E2E_EMAIL" || exit 1
fill '^Password$' "$E2E_PASSWORD" "$dots" || exit 1
adb shell input keyevent 66
sleep 25; shot signed-in
deps "after sign-in"
gms_restart "after sign-in"
front() {
  find '^Open menu$|^Sign in$' >/dev/null && return 0
  if adb shell pidof com.alfinega.educom >/dev/null; then
    echo "note: the app was sent to the background by the emulator; bringing it back"
    adb shell monkey -p com.alfinega.educom -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 5
  else echo "FAIL: the app stopped"; explain; exit 1; fi
}
front
find '^Open menu$' >/dev/null || adb shell input keyevent 66
front; tap '^Open menu$' || exit 1; sleep 2
tap '^Account and app$' || exit 1; sleep 3
adb logcat -c
tap '^Account and security$' || exit 1
echo "opened the camera test page (what a live lesson does at the start)"
for i in $(seq 1 20); do
  sleep 3
  if ! adb shell pidof com.alfinega.educom >/dev/null; then
    echo "FAIL: the app closed when the page asked for the camera and microphone"
    adb logcat -d -b crash | tail -120
    adb logcat -d | grep -aiE "FATAL|AndroidRuntime|chromium|cr_|WebView|Permission|educom|ActivityManager.*(died|crash|Kill)" | tail -150
    shot crashed; explain; exit 1
  fi
  dump
  if xy=$(python3 .github/e2e/ui.py "$out/ui.xml" '^While using the app$|^Only this time$|^Allow$'); then echo "permission dialog: allowing"; adb shell input tap $xy; continue; fi
  st=$(grep -o 'gum: [^"]*' "$out/ui.xml" | head -1); echo "page says: $st"
  case "$st" in *"ok, sending"*|*error*) break;; esac
done
sleep 15
gms_restart "during the lesson"
adb shell pidof com.alfinega.educom >/dev/null || { echo "FAIL: the app closed after the camera started"; adb logcat -d -b crash | tail -120; explain; exit 1; }
shot end
echo "--- page"; grep -o 'gum: [^"]*' "$out/ui.xml" | head -2
echo "--- webview/permission log"; adb logcat -d | grep -aiE "gum\]|Permission|FATAL|AndroidRuntime" | tail -40
echo "camera test finished without a crash"
