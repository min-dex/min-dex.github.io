"""Plan same-commit installer reuse and bind the tested installation files to their bytes."""
import argparse
from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
from urllib.parse import urlencode


TARGETS = ('mac-arm64', 'win-x64')
ARTIFACTS = ('mindex-mac-internal', 'mindex-win-internal')
WORKFLOW = 'desktop-release.yml'
BUILD_CHECKS = (
    'Verify candidate renderer and exercise local RTMPS',
    'Install candidate over TEST fixture and verify preservation',
    'Build and verify church internal installers without publication',
    'Verify preservation from published versions',
    'Retain published-version upgrade receipts',
    'Record the tested church installer bytes',
    'Retain verified church installers',
)
# The build runners own the latest baseline (including the delta test).
# Remaining versions run on independent machines, never concurrent NSIS installs.
UPGRADE_SHARDS = {'mac-arm64': 3, 'win-x64': 4}
UPGRADE_CHECKS = (
    'Download this run’s candidate installer',
    'Verify preservation from published versions',
    'Retain published-version upgrade receipts',
)
REQUIRED_CHECKS = {
    **{f'Upgrade {target} {i}': UPGRADE_CHECKS
       for target, count in UPGRADE_SHARDS.items() for i in range(count)},
    'Verify complete upgrade matrix': ('Check all upgrade receipts',),
    'Plan desktop verification': ('Check installer publication policy',),
    'Build win': BUILD_CHECKS,
    'Build mac': BUILD_CHECKS,
}


def internal_version(root):
    version = json.loads((root / 'package.json').read_text(encoding='utf-8')).get('version')
    policy = json.loads((root / 'internal-release.json').read_text(encoding='utf-8'))
    if not isinstance(policy, dict):
        raise ValueError('internal-release.json must contain an installer publication policy')
    if (not isinstance(version, str) or not re.fullmatch(r'\d+\.\d+\.\d+', version)
            or policy != {'version': version, 'delivery': 'church-internal', 'publish': True}
            or policy['publish'] is not True):
        raise ValueError(f'Installer publication policy mismatch: package.json={version!r}, '
                         f'internal-release.json={policy.get("version")!r}. '
                         'Set both versions to the same internal release version before building.')
    return version


def success(row):
    return row.get('status') == 'completed' and row.get('conclusion') == 'success'


def verified_checks(jobs):
    for name, steps in REQUIRED_CHECKS.items():
        matching = [job for job in jobs if job.get('name') == name]
        if len(matching) != 1 or not success(matching[0]):
            return False
        for step in steps:
            matching_steps = [row for row in matching[0].get('steps', []) if row.get('name') == step]
            if len(matching_steps) != 1 or not success(matching_steps[0]):
                return False
    return True


def artifact_ids(rows, now):
    chosen = []
    for name in ARTIFACTS:
        matching = [row for row in rows if row.get('name') == name]
        if len(matching) != 1:
            return ()
        row = matching[0]
        expires = datetime.fromisoformat(row['expires_at'].replace('Z', '+00:00'))
        if (row.get('expired') is not False or expires <= now + timedelta(minutes=45)
                or type(row['id']) is not int or row['id'] <= 0 or row['id'] in chosen):
            return ()
        chosen.append(row['id'])
    return tuple(chosen)


def find_candidate(get, repository, sha, current_run, now):
    base = f'repos/{repository}/actions'
    query = urlencode({'head_sha': sha, 'event': 'push', 'status': 'success', 'per_page': 30})
    for run in get(f'{base}/workflows/{WORKFLOW}/runs?{query}')['workflow_runs']:
        branch = run.get('head_branch') or ''
        run_id = run.get('id')
        attempt = run.get('run_attempt')
        if (type(run_id) is not int or run_id <= 0 or str(run_id) == current_run
                or type(attempt) is not int or attempt <= 0 or not success(run)
                or run.get('event') != 'push' or run.get('head_sha') != sha
                or (run.get('head_repository') or {}).get('full_name') != repository
                or run.get('path') != '.github/workflows/' + WORKFLOW
                or not (branch.startswith('codex/native-') or branch == 'codex/mindex-presenter-handoff')):
            continue
        endpoint = f'{base}/runs/{run_id}'
        jobs = get(f'{endpoint}/attempts/{attempt}/jobs?per_page=100')
        if jobs['total_count'] != len(jobs['jobs']) or not verified_checks(jobs['jobs']):
            continue
        artifacts = get(f'{endpoint}/artifacts?per_page=100')
        if artifacts['total_count'] != len(artifacts['artifacts']):
            continue
        ids = artifact_ids(artifacts['artifacts'], now)
        if ids:
            return str(run_id), ','.join(map(str, ids))
    return '', ''


def receipt_path(folder, target):
    return folder / f'verified-{target}.json'


def installer_record(folder, version, target):
    extension = 'exe' if target == 'win-x64' else 'dmg'
    file = folder / f'Mindex-{version}-{target}.{extension}'
    if not file.is_file() or file.is_symlink() or file.stat().st_size <= 1000000:
        raise ValueError(f'Missing or invalid installer: {file.name}')
    return file_record(file)


def file_record(file):
    digest = hashlib.sha256()
    with file.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return {'file': file.name, 'bytes': file.stat().st_size, 'sha256': digest.hexdigest()}


def installer_receipt(folder, version, target, sha, source_run):
    receipt = {'sourceCommit': sha, 'runId': source_run, 'version': version, 'target': target,
            'asset': installer_record(folder, version, target)}
    name = receipt['asset']['file']
    patches = list(folder.glob(name + '.from-*.delta'))
    if patches:
        patch, = patches
        if (not re.fullmatch(re.escape(name) + r'\.from-\d+\.\d+\.\d+\.delta', patch.name)
                or patch.is_symlink() or not patch.is_file()
                or not 0 < patch.stat().st_size <= receipt['asset']['bytes'] * 4 // 5):
            raise ValueError('Invalid installer delta')
        receipt['delta'] = file_record(patch)
    return receipt


def verified_installers(folder, version, sha, source_run):
    if any(folder.glob('*-mac-x64.dmg')):
        raise ValueError('Unexpected Intel Mac installer in release artifacts')
    records = []
    for target in TARGETS:
        receipt = installer_receipt(folder, version, target, sha, source_run)
        if json.loads(receipt_path(folder, target).read_text(encoding='utf-8')) != receipt:
            raise ValueError(f'Installer bytes or verification receipt mismatch: {target}')
        records.append(receipt['asset'])
        if 'delta' in receipt:
            records.append(receipt['delta'])
    return records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('operation', choices=('check', 'plan', 'record'))
    parser.add_argument('--folder', type=Path, default=Path('dist/internal'))
    parser.add_argument('--target', choices=TARGETS)
    args = parser.parse_args()
    if args.operation == 'check':
        print('Installer publication version:', internal_version(Path('.')))
    elif args.operation == 'record':
        if args.target is None:
            parser.error('record requires --target')
        receipt = installer_receipt(args.folder, internal_version(Path('.')), args.target,
                                    os.environ['GITHUB_SHA'], os.environ['GITHUB_RUN_ID'])
        path = receipt_path(args.folder, args.target)
        path.write_text(json.dumps(receipt) + '\n', encoding='utf-8')
    else:
        run, ids = '', ''
        if os.environ['GITHUB_EVENT_NAME'] == 'push' and os.environ['GITHUB_REF'] == 'refs/heads/main':
            def get(path):
                return json.loads(subprocess.check_output(['gh', 'api', path], text=True))
            try:
                run, ids = find_candidate(get, os.environ['GITHUB_REPOSITORY'], os.environ['GITHUB_SHA'],
                                          os.environ['GITHUB_RUN_ID'], datetime.now(timezone.utc))
            except (subprocess.CalledProcessError, OSError, KeyError, TypeError, ValueError, AttributeError):
                print('Candidate evidence unavailable; running the complete desktop gate.')
        with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as output:
            output.write(f'verified_run={run}\nartifact_ids={ids}\n')
        if run:
            message = f'Reusing two verified installers from exact-SHA Desktop Packages run {run}.'
            print(message)
            with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8') as output:
                output.write(f'{message} https://github.com/{os.environ["GITHUB_REPOSITORY"]}/actions/runs/{run}\n')


if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError) as error:
        raise SystemExit(str(error)) from error
