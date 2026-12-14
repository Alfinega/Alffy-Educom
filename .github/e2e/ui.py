# Finds an Android view in a uiautomator dump by its text or content description and prints its centre.
# Usage: python3 ui.py ui.xml "<label regex>" [--onscreen]   (exit 1 if not found)
import re, sys, xml.etree.ElementTree as ET
path, pattern = sys.argv[1], re.compile(sys.argv[2])
for n in ET.parse(path).iter("node"):
    label = n.get("content-desc") or n.get("text") or ""
    if not pattern.search(label):
        continue
    x1, y1, x2, y2 = map(int, re.findall(r"-?\d+", n.get("bounds", "[0,0][0,0]")))
    if x2 <= 0 or y2 <= 0 or x2 - x1 < 4:
        continue  # off screen
    print((x1 + x2) // 2, (y1 + y2) // 2)
    sys.exit(0)
sys.exit(1)
