"""Pack the approved transparent loops for the Three.js preview (Pillow required)."""

import json
from pathlib import Path

from PIL import Image, ImageSequence


ASSETS = Path(__file__).resolve().parents[1] / "public/images/run-scenes"
SIZE = (256, 285)
TEXTURE_EDGE = 2048
GUTTER = 1


def pack(mode):
    with Image.open(ASSETS / f"athlete-{mode}.webp") as clip:
        frames = [
            (frame.convert("RGBA").resize(SIZE, Image.Resampling.LANCZOS), frame.info["duration"])
            for frame in ImageSequence.Iterator(clip)
        ]
    bounds = [frame.getchannel("A").getbbox() for frame, _ in frames]
    left, top = min(box[0] for box in bounds), min(box[1] for box in bounds)
    right, bottom = max(box[2] for box in bounds), max(box[3] for box in bounds)
    width, height = right - left, bottom - top
    pitch_x, pitch_y = width + 2 * GUTTER, height + 2 * GUTTER
    columns, rows = TEXTURE_EDGE // pitch_x, TEXTURE_EDGE // pitch_y
    page_size = columns * rows
    destination = ASSETS / "atlases" / mode
    destination.mkdir(parents=True, exist_ok=True)
    pages = []
    for start in range(0, len(frames), page_size):
        batch = frames[start:start + page_size]
        page_columns = min(columns, len(batch))
        page_rows = (len(batch) + page_columns - 1) // page_columns
        sheet = Image.new("RGBA", (page_columns * pitch_x, page_rows * pitch_y))
        for index, (frame, _) in enumerate(batch):
            x = (index % page_columns) * pitch_x + GUTTER
            y = (index // page_columns) * pitch_y + GUTTER
            sheet.paste(frame.crop((left, top, right, bottom)), (x, y))
        name = f"frames-{len(pages)}.webp"
        sheet.save(destination / name, quality=86, method=4)
        pages.append({"image": name, "columns": page_columns, "count": len(batch)})
    data = {
        "size": SIZE,
        "region": [left, top, width, height],
        "gutter": GUTTER,
        "pages": pages,
        "durations": [duration for _, duration in frames],
    }
    (destination / "timeline.json").write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    for scene in ("desk-break", "weekend-at-home", "incline-training"):
        pack(scene)
