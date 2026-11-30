"""Convert eBible WEB Classic VPL into a native Mindex pack outside the repo."""
import argparse
import csv
import hashlib
import json
import re
from pathlib import Path
from uuid import UUID, uuid5
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SOURCE = "https://ebible.org/Scriptures/eng-web_vpl.zip"
EDITION_ID = str(uuid5(UUID("509938ea-4640-456c-894a-c262b25cad94"), SOURCE))
ALIASES = {"SOL": "SNG", "EZE": "EZK", "JOE": "JOL", "NAH": "NAM", "MAR": "MRK",
           "JOH": "JHN", "PHI": "PHP", "JAM": "JAS", "1JO": "1JN", "2JO": "2JN", "3JO": "3JN"}
SUPPLEMENT = {"TOB": "Tobit", "JDT": "Judith", "ESG": "Esther (Greek)", "WIS": "Wisdom of Solomon",
              "SIR": "Sirach", "BAR": "Baruch", "1MA": "1 Maccabees", "2MA": "2 Maccabees",
              "1ES": "1 Esdras", "PRM": "Prayer of Manasseh", "PSX": "Psalm 151",
              "3MA": "3 Maccabees", "4ES": "2 Esdras", "4MA": "4 Maccabees", "DNG": "Daniel (Greek)"}
VERSE = re.compile(r"([A-Z0-9]{3}) (\d+):(\d+)(?:-(\d+))? (.*)")


def build(source_archive, target):
    target = target.resolve()
    if target.is_relative_to(ROOT):
        raise ValueError("Keep complete scripture packs outside the source repository")
    if not target.name.endswith(".mindex-bible.json"):
        raise ValueError("Expected a .mindex-bible.json output")
    with zipfile.ZipFile(source_archive) as archive:
        exact_text = archive.read("eng-web_vpl.txt")
    with (ROOT / "data/scripture-books.csv").open(encoding="utf-8", newline="") as handle:
        canon = {row["code"]: row for row in csv.DictReader(handle)}
    books = {}
    verses = []
    for line in exact_text.decode("utf-8-sig").splitlines():
        if not line:
            continue
        match = VERSE.fullmatch(line)
        if not match:
            raise ValueError(f"Invalid VPL record at verse row {len(verses) + 1}")
        original, chapter, verse, end, text = match.groups()
        code = ALIASES.get(original, original)
        if code not in books:
            if code in canon:
                book = canon[code]
                books[code] = dict(code=code, name=book["english_name"], korean_name=book["korean_name"],
                                   short_name=book["short_name"], testament=book["testament"])
            else:
                books[code] = dict(code=code, name=SUPPLEMENT[code], testament="Deuterocanon / Apocrypha")
        verses.append(dict(book_code=code, chapter=int(chapter), verse=int(verse),
                           verse_end=int(end) if end else None, text=text))
    if set(books) != set(canon) | set(SUPPLEMENT):
        raise ValueError("Archive does not cover the complete WEB Classic edition")
    pack = dict(schema=1, source_sha256=hashlib.sha256(exact_text).hexdigest(),
                translation=dict(id=EDITION_ID, name="WEB Classic · 설치 팩", language="en",
                                 translation_key="eng-web-local", abbreviation="WEB Classic", source=SOURCE),
                books=list(books.values()), verses=verses)
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open("x", encoding="utf-8") as output:
        json.dump(pack, output, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(books)} books, {len(verses)} source records, {target.stat().st_size} bytes")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source_archive", type=Path)
    cli.add_argument("target", type=Path)
    args = cli.parse_args()
    build(args.source_archive, args.target)
