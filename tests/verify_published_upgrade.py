"""CI-only real published installer -> candidate upgrade, with synthetic data."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import uuid
from cleanup_desktop_ci import remove_completed_tree

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
try:
    from desktop_candidate import UPGRADE_SHARDS, installer_receipt, receipt_path, internal_version
finally:
    sys.path.pop(0)

API = 'https://api.github.com/repos/min-dex/min-dex.github.io/releases'
PUBLIC = 'https://github.com/min-dex/min-dex.github.io/releases/download/'
PUBLISHED_FIXTURES = Path(__file__).resolve().parent / 'fixtures' / 'published-desktop-upgrades.json'
SOURCES = {'1.0.0': 'c61f6a84e82d0ec81d102ca4e4947536eae853aa',
           '1.0.1': '37d12af3f619b3c4c71a16d070c8ca861a8e28c4',
           '1.0.2': 'd66c40c5cff97ce734bb323edea67d0c16f722e4',
           '1.0.4': '2976cde847676d1af2c13162deccb11ea4c0b66d',
           '1.0.5': '816705288a3c5abcc66e4903e48905290a5f00bc',
           '1.0.7': 'c5e87ee15a365e8fc24e8f8e805807b1c8be5402',
           '1.0.8': '03d666e58b6bd6a597ae64a1fc74d3ea85655d20',
           '1.0.9': 'd28903793cffa3b65be7c27231091061839ef855',
           '1.0.13': '82f2aa6bbc98323c50c1531d9af044089f3b7a44',
           '1.0.14': '0eae20b2fb20f22f664fe56c4dee19730ca0aa93',
           '1.0.16': 'daec157954a2989dfe9832dfb61f43a6482aaef7',
           '1.0.17': '9b88805a8af6cbe9ce26cbb0d7a63a8db0b8ea8c',
           '1.2.4': '7d5b13ed78ea104ab142a20c9ef7ecf4ce0d813c',
           '1.2.7': '1287996fdb847e9b83281cb86bd4b54cd0cbd376',
           '1.2.8': 'bc63ce003ae135bfeccc7c2f8f23117fcffd28d7',
           '1.2.10': 'c2e99056d3954ff91cdb3135f1a44a63e6b0191e',
           '1.2.12': '8a0af124d15d86e0f7aff0695a83908103e021d5',
           '1.2.16': '1b74c7dd87d1d62e37ca5c15cb69b7a512464b9e',
           '1.2.17': 'b5035a99146e8c2310038a019066a7e7ec015d97',
           '1.2.18': '73e9a82a743405d62d793cba6ebb8c5e00ec3bfb',
           '1.3.0': '4467868415f264d79d66e3bb7fa9766bfb769124',
           '1.3.1': 'a0da43e786a0726cf6eef851aa329755aa680459',
           '1.3.3': '6d0a33be50c0e6ef2a4c686cb827526d71678205',
           '1.3.4': 'a3d9377f962c558a2f97ab5ea89413c330a17d04',
           '1.3.5': 'aaa8fe9297025878a0e70d3efe4c9aebc26449a7',
           '1.3.6': 'e16ac6c4741fe9e137874b080da6004032645e0f',
           '1.3.7': '1285268e5abc3e7b0b6762faf8a9cc5d021a831e',
           '1.4.0': 'ef036f018f375008acab4791cec3438256364283',
           '1.4.1': 'b7120144849897d3dc0bcc30e5ac0ee5d15e3efb',
           '1.4.2': 'f604cd0f8a85a3c83f7a394bf4b0fdfd899b30a5',
           '1.4.3': 'a86f2eff77d114d18062c12ec9a9642eff298a4c',
           '1.5.0': '5372d9b7c4dda2dab8f34844f48a2615854e05bb'}
# Retired release identities stay in SOURCES for historical receipts.
PUBLISHED_SOURCES = {version: SOURCES[version] for version in ('1.2.10', '1.2.12', '1.2.16', '1.2.17', '1.2.18', '1.3.0', '1.3.1', '1.3.3', '1.3.4', '1.3.5', '1.3.6', '1.3.7', '1.4.0', '1.4.1', '1.4.2', '1.4.3', '1.5.0')}


def asset_record(receipt, version, target):
    if target not in ('mac-arm64', 'mac-x64', 'win-x64'):
        raise ValueError('Unsupported target')
    if receipt.get('version') != version or receipt.get('channel') != 'internal' or receipt.get('sourceCommit') != SOURCES[version]:
        raise ValueError('Published source identity mismatch')
    name = f'Mindex-{version}-{target}.' + ('exe' if target == 'win-x64' else 'dmg')
    records = [row for row in receipt.get('assets', []) if row.get('file') == name]
    if len(records) != 1:
        raise ValueError('Missing/duplicate published installer')
    row = records[0]
    if type(row.get('id')) is not int or row['id'] <= 0:
        raise ValueError('Invalid published asset ID')
    if not isinstance(row.get('bytes'), int) or not 0 < row['bytes'] < 5 * 1024**3:
        raise ValueError('Invalid installer size')
    if len(row.get('sha256', '')) != 64 or any(c not in '0123456789abcdef' for c in row['sha256']):
        raise ValueError('Invalid installer hash')
    return row


def upgrade_temp_root():
    root = Path(tempfile.gettempdir()).resolve()
    if sys.platform == 'win32' and root != Path(os.environ['RUNNER_TEMP']).resolve():
        raise RuntimeError('Windows TEMP/TMP must use the disposable RUNNER_TEMP volume')
    return root


def retry_download(read):
    for attempt in range(3):
        try:
            return read()
        except urllib.error.HTTPError as error:
            if error.code not in (401, 403, 408, 429, 500, 502, 503, 504) or attempt == 2:
                raise
            error.close()
        except (TimeoutError, ConnectionError, urllib.error.URLError):
            if attempt == 2:
                raise
        time.sleep(2 ** attempt)


def api_request(path, token, accept='application/vnd.github+json'):
    # Do not reuse a prior runner's cached authorization error or expired CDN redirect.
    separator = '&' if '?' in path else '?'
    url = API + path + separator + 'mindexVerify=' + uuid.uuid4().hex
    request = urllib.request.Request(url, headers={'Accept': accept})
    if token:
        # GitHub redirects downloads to its asset CDN. Do not forward the token.
        request.add_unredirected_header('Authorization', 'Bearer ' + token)
    return request


def open_release(request, timeout):
    try:
        return urllib.request.urlopen(request, timeout=timeout)
    except urllib.error.HTTPError as error:
        if error.code not in (401, 403) or not isinstance(request, urllib.request.Request) or not request.has_header('Authorization'):
            raise
        error.close()
        # Public assets may remain available even if a runner token is rejected.
        public = urllib.request.Request(request.full_url + '&public=1', headers=request.headers)
        return urllib.request.urlopen(public, timeout=timeout)


def download_installer(url, installer, record):
    digest = hashlib.sha256()
    with open_release(url, timeout=120) as response, installer.open('wb') as out:
        for block in iter(lambda: response.read(1024 * 1024), b''):
            out.write(block)
            digest.update(block)
            if out.tell() > record['bytes']:
                raise RuntimeError('Installer exceeds recorded size')
    if installer.stat().st_size != record['bytes'] or digest.hexdigest() != record['sha256']:
        raise RuntimeError('Published installer integrity mismatch')


def download_published_installer(installer, record, version, token):
    try:
        retry_download(lambda: download_installer(
            api_request(f"/assets/{record['id']}?download=1", token, 'application/octet-stream'),
            installer, record))
    except (TimeoutError, ConnectionError, urllib.error.URLError):
        # A public browser download serves the same immutable asset. The
        # pinned size and digest checks still apply to every byte.
        url = PUBLIC + 'church-v' + version + '/' + record['file']
        retry_download(lambda: download_installer(
            url + '?mindexVerify=' + uuid.uuid4().hex, installer, record))


def file_matches(path, record):
    if not path.is_file() or path.is_symlink() or path.stat().st_size != record['bytes']:
        return False
    digest = hashlib.sha256()
    with path.open('rb') as source:
        for block in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest() == record['sha256']


# Bound retained disk use on both cold and warm runners. All versions still run.
CACHED_VERSIONS = frozenset(sorted(PUBLISHED_SOURCES, key=lambda v: tuple(map(int, v.split('.'))))[-4:])


def obtain_published_installer(installer, record, version, token, *, cache=True):
    """Download once per immutable asset; a runner cache only replaces the transfer.

    Every cached byte is checked against the pinned size and SHA-256 before use,
    so a stale or damaged cache falls back to the published asset.
    """
    folder = os.environ.get('MINDEX_PUBLISHED_CACHE', '') if cache else ''
    cached = Path(folder) / (record['sha256'] + '-' + record['file']) if folder else None
    if cached and cached.is_file() and not cached.is_symlink():
        # A read-only installer can share an inode in the disposable runner.
        # Verify the exact path handed to the installer, including on copy fallback.
        try:
            os.link(cached, installer)
        except FileExistsError:
            raise
        except OSError:
            if file_matches(cached, record):
                shutil.copyfile(cached, installer)
                if not file_matches(installer, record):
                    raise RuntimeError('Published installer integrity mismatch')
                print(f'Published installer {version}: verified cache copy', flush=True)
                return
        else:
            if file_matches(installer, record):
                print(f'Published installer {version}: verified runner cache', flush=True)
                return
            installer.unlink()
    download_published_installer(installer, record, version, token)
    if cached:
        cached.parent.mkdir(parents=True, exist_ok=True)
        partial = cached.with_name(cached.name + '.' + uuid.uuid4().hex + '.partial')
        try:
            try:
                os.link(installer, partial)
            except OSError:
                shutil.copyfile(installer, partial)
            os.replace(partial, cached)
        finally:
            partial.unlink(missing_ok=True)


def partition(target):
    versions = sorted(PUBLISHED_SOURCES, key=lambda v: tuple(map(int, v.split('.'))))
    count = UPGRADE_SHARDS[target]
    if len(versions) <= count:
        raise ValueError('Not enough baselines for configured upgrade shards')
    return {'latest': versions[-1:], **{str(i): versions[i:-1:count] for i in range(count)}}


def validate_receipts(root, sha, run, version):
    expected = set()
    for target in UPGRADE_SHARDS:
        platform = target.split('-')[0]
        digest = None
        for part, versions in partition(target).items():
            folder = root / f'published-upgrade-{platform}-{part}'
            expected.add(folder.name)
            receipt = json.loads((folder / 'coverage.json').read_text(encoding='utf-8'))
            if part == 'latest':
                digest = receipt['sha256']
                if not isinstance(digest, str) or len(digest) != 64 or any(c not in '0123456789abcdef' for c in digest):
                    raise ValueError('Invalid candidate digest')
            if receipt != dict(sha=sha, run=run, version=version, target=target, part=part,
                               sha256=digest, completed=versions):
                raise ValueError(f'Upgrade coverage or candidate mismatch: {folder.name}')
            proofs = {p.name for p in folder.glob('*-proof.json') if p.stat().st_size}
            if proofs != {v + '-proof.json' for v in versions}:
                raise ValueError(f'Missing or unexpected upgrade proofs: {folder.name}')
        print(f'Checked {target}: {len(PUBLISHED_SOURCES)} upgrades, candidate {digest}')
    if {p.name for p in root.iterdir()} != expected:
        raise ValueError('Unexpected upgrade artifact set')


def main():
    if os.environ.get('GITHUB_ACTIONS') != 'true':
        raise RuntimeError('Disposable CI runner required; never install over a real profile')
    token = os.environ.pop('MINDEX_QA_GITHUB_TOKEN', '')
    if sys.argv[1:2] == ['--coverage']:
        validate_receipts(Path(sys.argv[2]), os.environ['GITHUB_SHA'], os.environ['GITHUB_RUN_ID'],
                          internal_version(Path('.')))
        return
    candidate, target, sha, version, *parts = sys.argv[1:]
    part = parts[0] if parts else None
    if len(parts) > 1:
        raise ValueError('Only one upgrade partition per runner')
    candidate = Path(candidate).resolve()
    if not candidate.is_file():
        raise ValueError('Candidate installer missing')
    receipt_dir = Path(os.environ['RUNNER_TEMP']) / ('published-upgrade-' + target)
    receipt_dir.mkdir(exist_ok=True)
    temp_root = upgrade_temp_root()
    print(f'Published upgrade temporary root: {temp_root}', flush=True)
    published = json.loads(PUBLISHED_FIXTURES.read_text(encoding='utf-8'))
    if published.keys() != PUBLISHED_SOURCES.keys():
        raise ValueError('Published upgrade fixture versions differ from the required matrix')
    versions = partition(target)[part] if part is not None else list(PUBLISHED_SOURCES)
    if part is not None:
        run = os.environ['GITHUB_RUN_ID']
        if sha != os.environ['GITHUB_SHA'] or version != internal_version(Path('.')):
            raise ValueError('Unexpected workflow identity')
        identity = installer_receipt(candidate.parent, version, target, sha, run)
        if candidate.name != identity['asset']['file']:
            raise ValueError('Wrong installer path')
        if part != 'latest':
            saved = json.loads(receipt_path(candidate.parent, target).read_text(encoding='utf-8'))
            if saved != identity:
                raise ValueError('Candidate does not match the build receipt')
    completed = []
    for previous in versions:
        # CI-only maintenance can reinstall a different build of the same version.
        if tuple(map(int, version.split('.'))) < tuple(map(int, previous.split('.'))):
            raise ValueError('Candidate is older than the published upgrade fixture')
        free = shutil.disk_usage(temp_root).free
        print(f'Published upgrade {previous}: free {free / 1024**3:.2f} GiB; required 26 GiB', flush=True)
        if free < 26 * 1024**3:
            raise RuntimeError('Need 20 GiB reserve plus 6 GiB for published upgrade fixture')
        record = asset_record(published[previous], previous, target)
        with tempfile.TemporaryDirectory(prefix='mindex-published-download-') as folder:
            installer = Path(folder) / record['file']
            obtain_published_installer(installer, record, previous, token, cache=previous in CACHED_VERSIONS)
            state = receipt_dir / (previous + '-install.json')
            proof = receipt_dir / (previous + '-proof.json')
            subprocess.run([sys.executable, 'tests/install_test_fixture.py', str(installer), str(state), 'internal'], check=True)
            exe = json.loads(state.read_text(encoding='utf-8'))['exe']
            for phase in ('seed', 'restart'):
                subprocess.run(['node', 'tests/test_desktop_upgrade.cjs', exe, str(proof), phase, SOURCES[previous], previous], check=True)
            if previous == max(published, key=lambda v: tuple(map(int, v.split('.')))) and previous != version:
                resources = (Path(exe).parent / 'resources' if target == 'win-x64'
                             else Path(exe).parent.parent / 'Resources')
                sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
                try:
                    from desktop_delta import installer_patch
                finally:
                    sys.path.pop(0)
                result = installer_patch(resources, candidate, previous)
                if result:
                    patch, digest, size = result
                    subprocess.run(['node', 'tests/verify_installer_delta.cjs', str(resources),
                                    str(patch), str(size), digest], check=True)
                    print(f'Verified delta {patch.stat().st_size} / {size} bytes', flush=True)
                else:
                    print('Installer reuse below threshold, retaining full download', flush=True)
            subprocess.run([sys.executable, 'tests/install_test_fixture.py', str(candidate), str(state), 'internal'], check=True)
            for phase in ('upgrade', 'restart'):
                subprocess.run(['node', 'tests/test_desktop_upgrade.cjs', exe, str(proof), phase, sha, version], check=True)
            # Only marker-owned, successful CI installation output is reproducible.
            root = Path(json.loads(state.read_text(encoding='utf-8'))['root'])
            assert root.parent.resolve() == Path(tempfile.gettempdir()).resolve()
            assert not root.is_symlink() and root.name.startswith('mindex-install-qa-')
            assert (root / 'fixture-only').read_text(encoding='utf-8') == 'kr.mindex.app.test'
            remove_completed_tree(root)
            saved = json.loads(proof.read_text(encoding='utf-8'))
            profile = Path(saved['profile']).parent
            profile_id = saved['token']
            assert len(profile_id) == 32 and all(c in '0123456789abcdef' for c in profile_id)
            assert profile.parent.resolve() == Path(tempfile.gettempdir()).resolve()
            assert not profile.is_symlink() and profile.name == 'mindex-isolated-upgrade-' + profile_id
            marker = profile / 'fixture-only.json'
            assert not marker.is_symlink()
            assert json.loads(marker.read_text(encoding='utf-8')) == {'token': profile_id, 'appId': 'kr.mindex.app.test'}
            remove_completed_tree(profile)
            completed.append(previous)
            print(f'PASS published {previous} -> {version} {target}; synthetic data preserved', flush=True)

    if part is not None:
        coverage = dict(sha=sha, run=run, version=version, target=target, part=part,
                        sha256=identity['asset']['sha256'], completed=completed)
        (receipt_dir / 'coverage.json').write_text(json.dumps(coverage), encoding='utf-8')


if __name__ == '__main__':
    main()
