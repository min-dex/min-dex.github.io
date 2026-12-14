"""Publish only same-SHA, fully verified church installers. No signing credentials."""
import hashlib, json, os, pathlib, subprocess, time

from desktop_candidate import internal_version, verified_installers

def gh(*args):
    return subprocess.check_output(['gh', *args], text=True)
# These files are outside the installed app and may change while its public
# version and immutable installers remain the same.
RELEASE_MAINTENANCE_FILES = frozenset({
    '.github/workflows/desktop-release.yml',
    'cloud/check.py',
    'docs/cloud-development.md',
    'docs/release-observability.md',
    'scripts/desktop_candidate.py',
    'scripts/publish-internal.py',
    'tests/fixtures/published-desktop-upgrades.json',
    'tests/test_internal_publication.py',
    'tests/test_pages_gate.py',
    'tests/verify_published_upgrade.py',
})

def preserve_existing_release(repo, tag, sha):
    release = json.loads(gh(
        'release', 'view', tag, '--json', 'tagName,targetCommitish,isDraft,isPrerelease'))
    source = release['targetCommitish']
    if (release['tagName'] != tag or release['isDraft'] or release['isPrerelease']
            or len(source) != 40 or any(char not in '0123456789abcdef' for char in source)):
        raise RuntimeError('Existing release has an unexpected identity')
    # The runner checkout is shallow, so a fetch of two individual commits
    # cannot prove ancestry. Ask the origin for the commit relationship.
    comparison = json.loads(gh('api', f'repos/{repo}/compare/{source}...{sha}?per_page=1'))
    if (comparison['status'] not in ('ahead', 'identical')
            or comparison['merge_base_commit']['sha'] != source):
        raise RuntimeError('Existing release source is outside the candidate history')
    subprocess.run(['git', 'fetch', '--no-tags', 'origin', source], check=True)
    changed = set(subprocess.check_output(
        ['git', 'diff', '--name-only', '--no-renames', '-z', source, sha],
        text=True).split('\0')) - {''}
    if changed - RELEASE_MAINTENANCE_FILES:
        raise RuntimeError('Version already exists; application changes require a new version')
    print('Preserved immutable release', tag, source, flush=True)

def ui_build(sha, version):
    build=json.loads(subprocess.check_output(['node','scripts/ui-manifest.cjs'],text=True))
    if build['sourceCommit'] != sha or build['productVersion'] != version or not build['ui']['files']:
        raise RuntimeError('Incorrect UI build identity')
    return build

def main():
    root=pathlib.Path('.')
    version=internal_version(root)
    sha=os.environ['GITHUB_SHA']; repo=os.environ['GITHUB_REPOSITORY']
    assert repo=='min-dex/min-dex.github.io' and os.environ['GITHUB_REF']=='refs/heads/main'
    # Main's successful web run includes Pages. Never reuse checks from another SHA.
    for _ in range(40):
        runs=json.loads(gh('api',f'repos/{repo}/actions/runs?head_sha={sha}&event=push&per_page=100'))['workflow_runs']
        web=[run for run in runs if run['name']=='Cloud web checks' and run['head_branch']=='main' and run['head_sha']==sha]
        if web and max(web,key=lambda r:r['id'])['conclusion']=='success': break
        if web and max(web,key=lambda r:r['id'])['conclusion'] in ['failure','cancelled','timed_out']: raise RuntimeError('Same-SHA web gate failed')
        time.sleep(30)
    else: raise RuntimeError('Same-SHA web/Pages gate not complete')
    assert json.loads(gh('api',f'repos/{repo}/git/ref/heads/main'))['object']['sha']==sha
    tag='church-v'+version
    existing=subprocess.run(['gh','release','view',tag],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    if existing.returncode==0:
        preserve_existing_release(repo, tag, sha)
        return
    source_run=os.environ.get('MINDEX_VERIFIED_NATIVE_RUN') or os.environ['GITHUB_RUN_ID']
    directory=root/'release-artifacts'
    records=verified_installers(directory,version,sha,source_run)
    files=[directory/item['file'] for item in records]
    receipt=root/'release-artifacts'/'internal-build.json'
    receipt.write_text(json.dumps({'version':version,'channel':'internal','sourceCommit':sha,'assets':[r for r in records if not r['file'].endswith('.delta')],
        'deltas':[r for r in records if r['file'].endswith('.delta')],'build':ui_build(sha,version)},indent=2)+'\n',encoding='utf-8')
    sums=root/'release-artifacts'/'SHA256SUMS.txt'
    sums.write_text(''.join(f"{x['sha256']}  {x['file']}\n" for x in records),encoding='utf-8')
    notes=root/'release-artifacts'/'release-notes.md'
    notes.write_text(f'Mindex {version} 교회 내부용\n\nApple Silicon Mac과 Windows x64용 설치본입니다. Mac 앱은 로컬 서명으로 무결성을 확인하며 Apple 공증은 받지 않았습니다. 첫 실행 시 macOS에서 이 앱을 허용해야 할 수 있습니다. Windows 설치본은 미서명입니다.\n\nWindows에서는 이 버전 설치 후 호환되는 화면 업데이트를 오른쪽 상단 업데이트 버튼으로 준비하고 다음 실행 때 적용할 수 있습니다. Mac과 Windows 모두 전체 설치 파일 다운로드와 검증을 지원합니다. 이전 버전에서 이 버전으로 올릴 때는 기존 업데이트 메뉴 또는 버튼에서 설치 파일을 받아 주세요. 설치 전 편집 내용을 저장하고 송출·앱을 종료해 주세요. Mac에서는 앱을 교체하고 Windows에서는 설치 화면의 안내를 따라 주세요.\n\n방송실 장비 검증은 보류되어 있으며 실제 유튜브 방송으로 검증한 배포가 아닙니다.\n\n소스: '+sha+'\n',encoding='utf-8')
    gh('release','create',tag,'--target',sha,'--title',f'Mindex {version} · 교회 내부용','--notes-file',str(notes),'--draft')
    gh('release','upload',tag,*map(str,files),str(receipt),str(sums))
    # Drafts have no public tag endpoint yet. Resolve their release ID first.
    draft=json.loads(gh('release','view',tag,'--json','databaseId'))
    release_id=draft['databaseId']
    assert isinstance(release_id,int) and release_id>0
    uploaded=json.loads(gh('api',f'repos/{repo}/releases/{release_id}'))
    assert uploaded['draft'] and uploaded['target_commitish']==sha
    assets={a['name']:a for a in uploaded['assets']}
    assert assets[receipt.name]['digest']=='sha256:'+hashlib.sha256(receipt.read_bytes()).hexdigest()
    for item in records:
        assert assets[item['file']]['size']==item['bytes']
        assert assets[item['file']].get('digest')=='sha256:'+item['sha256']
    assert json.loads(gh('api',f'repos/{repo}/git/ref/heads/main'))['object']['sha']==sha
    gh('release','edit',tag,'--draft=false','--latest')
    print('Published',tag,sha)
if __name__=='__main__': main()
