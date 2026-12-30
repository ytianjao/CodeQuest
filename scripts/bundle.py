#!/usr/bin/env python3
"""Bundle modular CodeQuest static prototype into a single zero-dependency HTML file."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
css = (ROOT / "styles.css").read_text(encoding="utf-8")
js_files = [
    "js/icons.js",
    "data/sources.js",
    "data/quests.js",
    "js/simulators.js",
    "js/atlas.js",
    "js/app.js",
]
js_bundle = "\n\n".join((ROOT / rel).read_text(encoding="utf-8") for rel in js_files)

html = (ROOT / "index.html").read_text(encoding="utf-8")
html = html.replace('  <link rel="stylesheet" href="styles.css" />', f"  <style>\n{css}\n  </style>")

script_tags = "\n".join(f'  <script src="{rel}"></script>' for rel in js_files)
# Escape any accidental </script> sequence inside JS string literals if present
safe_js = js_bundle.replace("</script>", "<\\/script>")
html = html.replace(script_tags, f"  <script>\n{safe_js}\n  </script>")

out_path = ROOT / "CodeQuest-Fusion-Standalone.html"
out_path.write_text(html, encoding="utf-8")
print(f"Bundled {out_path.name} ({out_path.stat().st_size / 1024:.1f} KB)")
