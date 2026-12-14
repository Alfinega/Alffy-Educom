#!/usr/bin/env bash
# Runs the test build under a virtual screen, takes screenshots, and fails if any feature opened its own window.
set -u
out=e2e-out; mkdir -p $out
python3 .github/e2e/logger.py > $out/app.log 2>&1 &
Xvfb :99 -screen 0 1400x900x24 & sleep 2
export DISPLAY=:99
dbus-run-session -- desktop/src-tauri/target/release/educom-desktop > $out/stdout.log 2>&1 &
for t in 30 45 50 65 70 85 90 100; do
  sleep $(( t - ${last:-0} )); last=$t
  import -window root $out/screen-$t.png 2>/dev/null
  xwininfo -root -tree | grep -E '"[^"]*EDUCOM[^"]*"' > $out/windows-$t.txt || true
done
echo "--- app log"; cat $out/app.log
echo "--- windows"; cat $out/windows-100.txt
fail=0
if grep -h '· EDUCOM' $out/windows-*.txt >/dev/null; then echo "FAIL: a feature opened its own window"; fail=1; fi
grep -q "FAIL" $out/app.log && fail=1
grep -q "^APP: shown" $out/app.log || { echo "FAIL: no feature showed"; fail=1; }
exit $fail
