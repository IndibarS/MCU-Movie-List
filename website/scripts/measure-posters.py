"""Refresh poster dimensions after replacing artwork (requires Pillow)."""
import json
from pathlib import Path
from PIL import Image

dist = Path(__file__).resolve().parents[1] / "dist"
manifest = dist / "posters.json"
posters = json.loads(manifest.read_text(encoding="utf-8"))
for poster in posters.values():
    with Image.open(dist / poster["image"]) as art:
        poster["width"], poster["height"] = art.size
manifest.write_text(json.dumps(posters, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
