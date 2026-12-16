"""Assemble optional native render tiles or create lightweight gallery previews."""

from pathlib import Path
import sys

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
STUDIES = ("etch", "deposition", "generac", "usc", "vindeep", "larsen", "banco")


def stitch(tile_dir, output):
    width, height, padding = 3840, 2160, 32
    with Image.new("RGB", (2 * width, 2 * height)) as master:
        for row in range(2):
            for column in range(2):
                with Image.open(tile_dir / f"{row}-{column}.png") as tile:
                    if tile.size != (width+2*padding, height+2*padding):
                        raise ValueError(f"Unexpected native tile size: {tile.size}")
                    section = tile.crop((padding,padding,padding+width,padding+height))
                    master.paste(section, (column*width,row*height))
        master.save(output, quality=94, subsampling=0, optimize=True)


def previews():
    for study in STUDIES:
        with Image.open(ROOT / "studio" / f"{study}-assembled-8k.jpg") as master:
            if master.size != (7680,4320):
                raise ValueError(f"Unexpected master resolution for {study}")
            preview = master.resize((960,540), Image.Resampling.LANCZOS)
            preview.save(ROOT / "studio" / f"{study}-preview.jpg", quality=88, optimize=True)


if __name__ == "__main__":
    if len(sys.argv) == 3:
        stitch(Path(sys.argv[1]), Path(sys.argv[2]))
    elif len(sys.argv) == 1:
        previews()
    else:
        raise SystemExit("Pass a tile directory and output file, or no arguments to make previews.")
