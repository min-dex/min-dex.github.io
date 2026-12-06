"""Stage only public files committed at the tested HEAD, never the working tree."""
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import tarfile
import tempfile

DEVELOPMENT_DIRECTORIES = frozenset({'.github', 'cloud', 'tests', 'tools', 'migrations', 'electron'})
AUTHORING_FILES = frozenset({Path('data/hymn-musical-structure.json')})


# Reviewed standalone broadcast preview only; never publish all development tools.
PUBLIC_BROADCAST_FILES = frozenset({
    'index.html', 'prototype.mjs', 'prototype.css', 'capture-input.mjs',
    'frame-cadence.mjs', 'caption-transition.mjs', 'output-routing.mjs',
    'live.mjs', 'youtube.mjs', 'blocked-slate.png',
    'hall-output.html', 'hall-output.mjs', 'hall-window.js',
})


def is_public_path(path):
    if len(path.parts) == 3 and path.parts[:2] == ('tools', 'broadcast-prototype'):
        return path.name in PUBLIC_BROADCAST_FILES

    return path not in AUTHORING_FILES and not (path.parts and path.parts[0] in DEVELOPMENT_DIRECTORIES)


ASSET_PLACEHOLDER = re.compile(r'^        const fallbackAssets = \{\};$', re.M)


def asset_hashes(directory):
    """Content hash of every top-level script/style the boot loader can request."""
    return {
        path.name: hashlib.sha256(path.read_bytes()).hexdigest()[:12]
        for path in sorted(Path(directory).iterdir())
        if path.is_file() and path.suffix in ('.js', '.css')
    }


def embed_asset_map(html, assets):
    if len(ASSET_PLACEHOLDER.findall(html)) != 1:
        raise ValueError('Boot loader asset map placeholder missing or ambiguous')
    literal = json.dumps(assets, separators=(',', ':'), sort_keys=True)
    return ASSET_PLACEHOLDER.sub(lambda _: f'        const fallbackAssets = {literal};', html)


def embed_asset_hashes(destination):
    """Version boot scripts/styles by published bytes, so unchanged files stay cached."""
    page = Path(destination) / 'index.html'
    html = page.read_text(encoding='utf-8')
    if 'const fallbackVersion = "' not in html:
        return {}
    assets = asset_hashes(destination)
    page.write_text(embed_asset_map(html, assets), encoding='utf-8')
    return assets


def stage(root, destination):
    destination = Path(destination)
    destination.mkdir(parents=True, exist_ok=False)
    # Keep all runtime assets/data/docs; omit only top-level development tooling.
    # Always use tested committed bytes, not local fixtures or working-tree edits.
    with tempfile.TemporaryFile() as archive:
        subprocess.run(['git', 'archive', '--format=tar', 'HEAD'], cwd=root,
                       stdout=archive, check=True)
        archive.seek(0)
        with tarfile.open(fileobj=archive) as bundle:
            members = bundle.getmembers()
            for member in members:
                path = Path(member.name)
                if path.is_absolute() or '..' in path.parts or not (member.isfile() or member.isdir()):
                    raise ValueError('Pages artifact must contain regular relative files only')
                if path.name == '.env' or path.name.startswith('.env.'):
                    raise ValueError('Environment files are not publishable')
            bundle.extractall(destination, members=[m for m in members if is_public_path(Path(m.name))])
    subprocess.run(['node', str(Path(__file__).resolve().parents[1] / 'scripts/product-identity.cjs'),
                    str(root), str(destination)], check=True)
    if not (destination / 'index.html').is_file():
        raise ValueError('Pages entry point missing')
    embed_asset_hashes(destination)


if __name__ == '__main__':
    stage(Path(__file__).resolve().parents[1], sys.argv[1])
