"""Build lossless, preview-sized derivatives; never replace output/print originals."""
import re
from io import BytesIO
from pathlib import Path
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT/'assets/worship-backgrounds'
match=re.search(r'const WORSHIP_BACKGROUND_STATIC_FILES = new Set\(\[(.*?)\]\)',(ROOT/'app.js').read_text(),re.S)
names=re.findall(r'"([^"]+\.png)"',match[1])
(SOURCE/'previews').mkdir(exist_ok=True)
for name in names:
    with Image.open(SOURCE/name) as image:
        image.thumbnail((1280,1280),Image.Resampling.LANCZOS)
        encodings = []
        for quality in (75, 100):
            target = BytesIO()
            image.save(target, format='WEBP', lossless=True, quality=quality, method=6, exact=True)
            encodings.append(target.getvalue())
        output = SOURCE/'previews'/Path(name).with_suffix('.webp')
        best = min(encodings, key=len)
        if output.exists():
            old = output.read_bytes()
            with Image.open(BytesIO(old)) as previous, Image.open(BytesIO(best)) as candidate:
                if (len(old) <= len(best) and previous.size == candidate.size and previous.mode == candidate.mode
                        and previous.tobytes() == candidate.tobytes()):
                    continue
        output.write_bytes(best)
print(f'Built {len(names)} preview backgrounds; originals unchanged')
