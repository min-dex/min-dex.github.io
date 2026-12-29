"""Offline deployment contract + committed-only artifact regression."""
import importlib.util
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import yaml

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('stage_pages', ROOT / 'cloud/stage_pages.py')
stager = importlib.util.module_from_spec(spec)
spec.loader.exec_module(stager)
native_spec = importlib.util.spec_from_file_location('desktop_candidate', ROOT / 'scripts/desktop_candidate.py')
native = importlib.util.module_from_spec(native_spec)
native_spec.loader.exec_module(native)


class DesktopGate(unittest.TestCase):
    def setUp(self):
        self.repo = 'min-dex/min-dex.github.io'
        self.sha = 'a' * 40
        self.now = datetime(2026, 12, 11, tzinfo=timezone.utc)
        self.run = {'id': 11, 'run_attempt': 2, 'event': 'push', 'head_sha': self.sha,
                    'head_repository': {'full_name': self.repo},
                    'path': '.github/workflows/desktop-release.yml',
                    'head_branch': 'codex/native-fixture', 'status': 'completed', 'conclusion': 'success'}
        self.jobs = [self.passed(name, steps=[self.passed(step) for step in steps])
                     for name, steps in native.REQUIRED_CHECKS.items()]
        self.artifacts = [
            {'id': index, 'name': name, 'expired': False,
             'expires_at': (self.now + timedelta(hours=2)).isoformat()}
            for index, name in enumerate(native.ARTIFACTS, 20)
        ]

    @staticmethod
    def passed(name, **extra):
        return dict(name=name, status='completed', conclusion='success', **extra)

    def guarded_lookup(self, path):
        if '/workflows/desktop-release.yml/runs?' in path:
            self.assertIn('head_sha=' + self.sha, path)
            return {'workflow_runs': [self.run]}
        if '/runs/11/attempts/2/jobs?' in path:
            return {'total_count': len(self.jobs), 'jobs': self.jobs}
        if '/runs/11/artifacts?' in path:
            return {'total_count': len(self.artifacts), 'artifacts': self.artifacts}
        self.fail('Unexpected lookup: ' + path)

    def find(self):
        return native.find_candidate(self.guarded_lookup, self.repo, self.sha, '12', self.now)

    def test_reuse_only_the_exact_successful_attempt_and_pinned_artifact_ids(self):
        self.assertEqual(self.find(), ('11', '20,21'))
        for change in ({'head_sha': 'b' * 40}, {'head_repository': {'full_name': 'fork/example'}},
                       {'head_branch': 'main'}, {'path': '.github/workflows/cloud-check.yml'},
                       {'id': 12}, {'event': 'workflow_dispatch'}, {'event': 'pull_request'},
                       {'status': 'in_progress'}, {'conclusion': 'failure'}):
            original = self.run.copy()
            self.run.update(change)
            self.assertEqual(self.find(), ('', ''), change)
            self.run = original

    def test_missing_failed_or_ambiguous_evidence_requires_the_full_gate(self):
        mac = self.jobs[-1]
        self.jobs.pop()
        self.assertEqual(self.find(), ('', ''))
        self.jobs.append(mac)
        step = mac['steps'][-1]
        step['conclusion'] = 'skipped'
        self.assertEqual(self.find(), ('', ''))
        step['conclusion'] = 'success'
        self.jobs.append(mac)
        self.assertEqual(self.find(), ('', ''))
        self.jobs.pop()
        asset = self.artifacts.pop()
        self.assertEqual(self.find(), ('', ''))
        self.artifacts.append(asset)
        asset['expired'] = True
        self.assertEqual(self.find(), ('', ''))
        asset['expired'] = False
        asset['expires_at'] = (self.now + timedelta(minutes=20)).isoformat()
        self.assertEqual(self.find(), ('', ''))
        asset['expires_at'] = (self.now + timedelta(hours=2)).isoformat()
        self.artifacts.append({**asset, 'id': 99})
        self.assertEqual(self.find(), ('', ''))

    def test_every_upgrade_job_and_step_is_required_for_reuse(self):
        for job in self.jobs.copy():
            with self.subTest(job=job['name']):
                self.jobs.remove(job)
                self.assertEqual(self.find(), ('', ''))
                self.jobs.insert(list(native.REQUIRED_CHECKS).index(job['name']), job)
                for row in [job, *job['steps']]:
                    for result in ('failure', 'cancelled', 'skipped'):
                        row['conclusion'] = result
                        self.assertEqual(self.find(), ('', ''))
                    row['conclusion'] = 'success'
        self.assertEqual(self.find(), ('11', '20,21'))

    def test_workflow_preflight_preserves_checks_and_gates_both_publication_paths(self):
        jobs = yaml.safe_load((ROOT / '.github/workflows/desktop-release.yml').read_text())['jobs']
        plan, build, publish = (jobs[name] for name in ('native-plan', 'build', 'internal-release'))
        self.assertEqual(plan['permissions'], {'contents': 'read', 'actions': 'read'})
        self.assertEqual(plan['steps'][1]['run'], 'python3 scripts/desktop_candidate.py check')
        self.assertEqual(build['needs'], 'native-plan')
        self.assertEqual(build['if'], "${{ needs.native-plan.outputs.verified_run == '' }}")
        self.assertNotIn('verify-intel', jobs)
        self.assertEqual(native.TARGETS, ('mac-arm64', 'win-x64'))
        self.assertEqual(native.ARTIFACTS, ('mindex-mac-internal', 'mindex-win-internal'))
        self.assertEqual({item['platform'] for item in build['strategy']['matrix']['include']}, {'mac', 'win'})
        for platform in ('mac', 'win'):
            self.assertEqual(native.REQUIRED_CHECKS['Build ' + platform], native.BUILD_CHECKS)
        self.assertEqual(jobs['draft-release']['needs'], 'build')
        self.assertEqual(publish['needs'], ['native-plan', 'build', 'upgrades', 'upgrade-coverage'])
        shards = jobs['upgrades']
        self.assertEqual(shards['needs'], ['native-plan', 'build'])
        self.assertFalse(shards['strategy']['fail-fast'])
        self.assertEqual(shards['strategy']['max-parallel'], 2)
        self.assertEqual(jobs['upgrade-coverage']['needs'], ['build', 'upgrades'])
        self.assertEqual(jobs['upgrade-coverage']['name'], 'Verify complete upgrade matrix')
        matrix = shards['strategy']['matrix']['include']
        expected = [(target, i) for target, count in native.UPGRADE_SHARDS.items() for i in range(count)]
        self.assertCountEqual([(row['target'], row['part']) for row in matrix], expected)
        for row in matrix:
            target = row['target']
            self.assertEqual(row['platform'], target.split('-')[0])
            self.assertEqual(row['os'], 'macos-26' if target == 'mac-arm64' else 'windows-latest')
            self.assertEqual(native.REQUIRED_CHECKS[f"Upgrade {target} {row['part']}"], native.UPGRADE_CHECKS)
        for name in native.UPGRADE_CHECKS:
            step = next(step for step in shards['steps'] if step.get('name') == name)
            self.assertNotIn('continue-on-error', step)
        for result in ('success', 'skipped'):
            for key in ('upgrades', 'upgrade-coverage'):
                self.assertIn(f"needs.{key}.result == '{result}'", publish['if'])
        for part in ("github.ref == 'refs/heads/main'", "github.event_name == 'push'", "!cancelled()",
                     "needs.native-plan.result == 'success'", "needs.build.result == 'success'",
                     "needs.build.result == 'skipped'"):
            self.assertIn(part, publish['if'])
        for name in native.BUILD_CHECKS:
            step = next(step for step in build['steps'] if step.get('name') == name)
            self.assertNotIn('continue-on-error', step)
        download = next(step for step in publish['steps'] if step.get('name') == 'Download the exact verified candidate artifacts')
        self.assertEqual(download['with']['run-id'], '${{ needs.native-plan.outputs.verified_run }}')
        self.assertEqual(download['with']['artifact-ids'], '${{ needs.native-plan.outputs.artifact_ids }}')

    def test_unavailable_api_and_non_main_runs_emit_the_full_build_plan(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            output = root / 'outputs'
            env = {'GITHUB_OUTPUT': str(output), 'GITHUB_EVENT_NAME': 'push', 'GITHUB_REF': 'refs/heads/main',
                   'GITHUB_SHA': self.sha, 'GITHUB_RUN_ID': '12', 'GITHUB_REPOSITORY': self.repo}
            for event, branch, calls in (('push', 'refs/heads/main', 1),
                                         ('push', 'refs/heads/codex/native-fixture', 0),
                                         ('workflow_dispatch', 'refs/heads/main', 0)):
                output.write_text('')
                with patch.dict(os.environ, {**env, 'GITHUB_EVENT_NAME': event, 'GITHUB_REF': branch}), \
                     patch('sys.argv', ['desktop_candidate.py', 'plan']), \
                     patch.object(native.subprocess, 'check_output',
                                  side_effect=subprocess.CalledProcessError(1, 'gh')) as api:
                    native.main()
                self.assertEqual(api.call_count, calls)
                self.assertEqual(output.read_text(), 'verified_run=\nartifact_ids=\n')


class PagesGate(unittest.TestCase):
    def test_gate_and_permissions(self):
        workflow = yaml.safe_load((ROOT / '.github/workflows/cloud-check.yml').read_text())
        check = workflow['jobs']['offline-web']
        deploy = workflow['jobs']['deploy-pages']
        scope = workflow['jobs']['scope']
        self.assertEqual(check['needs'], 'scope')
        self.assertEqual(check['timeout-minutes'], 40)
        self.assertEqual(scope['steps'][1]['run'], 'python3 cloud/check_scope.py')
        self.assertEqual(scope['steps'][2]['name'], 'Scope proof: ${{ steps.plan.outputs.signature }}')
        self.assertEqual(check['env']['MINDEX_CHECK_PROFILE'], '${{ needs.scope.outputs.profile }}')
        self.assertEqual(check['env']['MINDEX_CHECK_SMOKES'], '${{ needs.scope.outputs.smokes }}')
        self.assertEqual(check['env']['MINDEX_CHECK_SIGNATURE'], '${{ needs.scope.outputs.signature }}')
        self.assertEqual(deploy['needs'], 'offline-web')
        self.assertEqual(deploy['if'], "github.ref == 'refs/heads/main' && github.event_name != 'pull_request'")
        self.assertEqual(check['strategy']['matrix']['shard'], [0, 1, 2, 3])
        self.assertFalse(check['strategy']['fail-fast'])
        self.assertEqual(check['concurrency'], {
            'group': 'cloud-check-${{ github.event_name }}-${{ github.ref }}-${{ matrix.shard }}',
            'cancel-in-progress': True,
        })
        command = next(step['run'] for step in check['steps'] if 'cloud/check.py' in step.get('run', ''))
        self.assertIn('--shard-index ${{ matrix.shard }} --shard-count 4', command)
        self.assertNotIn('continue-on-error', check)
        for step in check['steps']:
            self.assertNotIn('continue-on-error', step)
        self.assertTrue(any('cloud/check.py' in step.get('run', '') for step in check['steps']))
        self.assertEqual(workflow['permissions'], {'contents': 'read'})
        self.assertEqual(check['permissions'], {'contents': 'read', 'actions': 'read'})
        self.assertEqual(check['steps'][0]['with']['sparse-checkout'], 'cloud')
        hydrate = next(step for step in check['steps'] if step.get('name') == 'Hydrate full tested source only when checks are required')
        self.assertEqual(hydrate['run'], 'git sparse-checkout disable')
        self.assertLess(1, check['steps'].index(hydrate))
        reuse_step = next(step for step in check['steps'] if step.get('id') == 'verified')
        self.assertEqual(reuse_step['run'], 'python3 cloud/reuse_checks.py')
        for step in check['steps'][2:]:
            if step.get('id') in ('python', 'pip-cache-seed'):
                continue
            self.assertEqual(step['if'], "steps.verified.outputs.reuse != 'true'")
        python_step = next(step for step in check['steps'] if step.get('uses') == 'actions/setup-python@v5')
        self.assertEqual(python_step['with']['cache'], 'pip')
        self.assertEqual(python_step['with']['cache-dependency-path'], 'cloud/requirements.txt')
        setup_step = next(step for step in check['steps'] if step.get('run') == 'bash cloud/setup.sh')
        self.assertNotIn('cache-hit', setup_step['if'])
        setup = (ROOT / 'cloud/setup.sh').read_text()
        self.assertIn('pip install -r cloud/requirements.txt', setup)
        self.assertIn('playwright install --with-deps chromium webkit', setup)
        self.assertEqual(deploy['permissions'], {'contents': 'read', 'pages': 'write', 'id-token': 'write'})
        self.assertEqual(deploy['steps'][0]['with']['ref'], '${{ github.sha }}')
        self.assertIn('origin/main', deploy['steps'][1]['run'])
        self.assertEqual(deploy['concurrency'], {'group': 'pages', 'cancel-in-progress': False})
        self.assertEqual(deploy['steps'][-1]['uses'], 'actions/deploy-pages@v4')
        # Default success() dependency semantics block failed/cancelled parents.
        self.assertNotIn('always()', deploy['if'])
        timing = workflow['jobs']['timing']
        self.assertEqual(timing['needs'], ['scope', 'offline-web', 'deploy-pages'])
        self.assertEqual(timing['if'], 'always()')
        self.assertEqual(timing['permissions'], {'contents':'read', 'actions':'read'})
        self.assertEqual(timing['steps'][0]['with']['sparse-checkout'], 'cloud')
        self.assertEqual(timing['steps'][1]['run'], 'python3 cloud/record_ci_timing.py')
        self.assertEqual(timing['steps'][2]['uses'], 'actions/upload-artifact@v4')
        self.assertEqual(timing['steps'][2]['with']['retention-days'], 14)

    def test_default_branch_seed_does_not_repeat_checks_or_browser_setup(self):
        workflow = yaml.safe_load((ROOT / '.github/workflows/cloud-check.yml').read_text())
        steps = workflow['jobs']['offline-web']['steps']
        python = next(step for step in steps if step.get('id') == 'python')
        seed = next(step for step in steps if step.get('id') == 'pip-cache-seed')
        self.assertEqual(python['uses'], 'actions/setup-python@v5')
        self.assertEqual(python['if'], "steps.verified.outputs.reuse != 'true' || (github.ref == 'refs/heads/main' && matrix.shard == 0)")
        self.assertEqual(seed['if'], "github.ref == 'refs/heads/main' && matrix.shard == 0 && steps.verified.outputs.reuse == 'true' && steps.python.outputs.cache-hit != 'true'")
        self.assertEqual(seed['timeout-minutes'], 2)
        self.assertEqual(seed['run'], 'python -m pip download --only-binary=:all: --requirement cloud/requirements.txt --dest "$RUNNER_TEMP/mindex-pip-cache-seed"')
        self.assertLess(steps.index(python), steps.index(seed))
        for command in ('bash cloud/setup.sh', '.cache/cloud-venv/bin/python cloud/check.py --shard-index ${{ matrix.shard }} --shard-count 4'):
            step = next(step for step in steps if step.get('run') == command)
            self.assertEqual(step['if'], "steps.verified.outputs.reuse != 'true'")

    def test_artifact_ignores_untracked_and_modified_files(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder) / 'repo'
            root.mkdir()
            def git(*args):
                return subprocess.run(['git', *args], cwd=root, check=True, capture_output=True)
            git('init')
            (root / 'index.html').write_text('tested commit')
            excluded = ['tests/fixture.json', 'cloud/check.py', '.github/workflows/test.yml',
                        'tools/build.js', 'tools/broadcast-prototype/private.json',
                        'tools/broadcast-prototype/nested/index.html', 'migrations/schema.sql', 'electron/main.js',
                        'data/hymn-musical-structure.json']
            retained = ['assets/tests/image.webp', 'assets/video.mp4', 'vendor/LICENSE',
                        'assets/hymn-scores/manifest.json', 'assets/hymn-scores/manifest.runtime.json',
                        'mindex.hymn-structure.runtime.json',
                        'data/runtime.json', 'docs/manual.md', '.nojekyll', 'app.js'] + [
                        'tools/broadcast-prototype/' + name for name in stager.PUBLIC_BROADCAST_FILES]
            for name in excluded + retained:
                path = root / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text('committed fixture')
            (root / 'package.json').write_text(json.dumps({'version':'0.1.1'}))
            (root / 'product-release.json').write_text(json.dumps({'channel':'development','changes':['검증용 변경']}))
            (root / 'mindex-release.json').write_text(json.dumps({'version':'fixture-build'}))
            git('add', '.')
            git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-m', 'fixture')
            (root / 'index.html').write_text('not tested')
            (root / 'private-backup.json').write_text('synthetic untracked fixture')
            target = Path(folder) / 'site'
            stager.stage(root, target)
            self.assertEqual((target / 'index.html').read_text(), 'tested commit')
            self.assertFalse((target / 'private-backup.json').exists())
            self.assertFalse((target / '.git').exists())
            identity=json.loads((target / 'mindex-build.json').read_text())
            self.assertEqual(identity['sourceCommit'],git('rev-parse','HEAD').stdout.decode().strip())
            self.assertEqual(identity['channel'],'development')
            self.assertEqual(identity['productVersion'],'0.1.1')
            for name in excluded:
                self.assertFalse((target / name).exists(), name)
            for name in retained:
                self.assertEqual((target / name).read_text(), 'committed fixture', name)

    def test_boot_assets_are_versioned_by_published_bytes(self):
        source = (ROOT / 'index.html').read_text()
        self.assertEqual(len(stager.ASSET_PLACEHOLDER.findall(source)), 1)
        self.assertIn('version === fallbackVersion && Object.hasOwn(fallbackAssets, path)', source)
        with tempfile.TemporaryDirectory() as folder:
            site = Path(folder)
            (site / 'index.html').write_text(source)
            (site / 'app.js').write_text('one')
            (site / 'styles.css').write_text('two')
            (site / 'data.json').write_text('{}')
            assets = stager.embed_asset_hashes(site)
            self.assertEqual(set(assets), {'app.js', 'styles.css'})
            self.assertTrue(all(len(value) == 12 for value in assets.values()))
            html = (site / 'index.html').read_text()
            self.assertIn('const fallbackAssets = ' + json.dumps(assets, separators=(',', ':'), sort_keys=True) + ';', html)
            # A second embed or a missing placeholder must fail, never publish stale hashes.
            with self.assertRaises(ValueError):
                stager.embed_asset_hashes(site)
            (site / 'app.js').write_text('changed')
            self.assertNotEqual(stager.asset_hashes(site)['app.js'], assets['app.js'])
            self.assertEqual(stager.asset_hashes(site)['styles.css'], assets['styles.css'])


if __name__ == '__main__':
    unittest.main()
