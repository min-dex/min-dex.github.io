"""Install an unsigned TEST artifact in a marker-owned temporary directory only."""
import errno
import json, os, pathlib, plistlib, re, shutil, subprocess, sys, tempfile, time
artifact=pathlib.Path(sys.argv[1]).resolve()
state=pathlib.Path(sys.argv[2]).resolve()
if state.exists():
    saved=json.loads(state.read_text()); root=pathlib.Path(saved['root'])
    assert root.parent.resolve()==pathlib.Path(tempfile.gettempdir()).resolve()
    assert not root.is_symlink() and root.name.startswith('mindex-install-qa-')
    assert (root/'fixture-only').read_text()=='kr.mindex.app.test'
else:
    root=pathlib.Path(tempfile.mkdtemp(prefix='mindex-install-qa-')).resolve()
    (root/'fixture-only').write_text('kr.mindex.app.test')
internal = len(sys.argv)>3 and sys.argv[3]=='internal'
assert artifact.name.startswith('Mindex-' if internal else 'Mindex-Test-')
app_name = 'Mindex' if internal else 'Mindex Test'
if sys.platform=='darwin':
    mount=root/'mounted'; mount.mkdir(exist_ok=True)
    attached = plistlib.loads(subprocess.check_output(
        ['hdiutil', 'attach', str(artifact), '-nobrowse', '-readonly', '-mountpoint', str(mount), '-plist']))
    entities = attached['system-entities']
    mounted = next(entry['dev-entry'] for entry in entities if entry.get('mount-point') == str(mount))
    device_match = re.fullmatch(r'(/dev/disk[0-9]+)(?:s[0-9]+)*', mounted)
    if not device_match or not any(entry.get('dev-entry') == device_match[1] for entry in entities):
        raise RuntimeError('Cannot identify the disk image attached for the owned test mount')
    device = device_match[1]
    try:
        source=mount/(app_name+'.app'); destination=root/(app_name+'.app')
        if destination.exists(): shutil.rmtree(destination)
        subprocess.run(['ditto',str(source),str(destination)],check=True)
    finally:
        # An unsuccessful eject can unmount the path before the device disappears.
        # Use the attach receipt and verify ownership before each retry.
        for attempt in range(5):
            result = subprocess.run(['hdiutil', 'detach', device], capture_output=True, text=True)
            if result.returncode == 0:
                break
            sys.stderr.write(result.stderr)
            transient = result.returncode == errno.EBUSY or any(
                message in result.stderr for message in ('Resource busy', 'No such file or directory'))
            if not transient:
                result.check_returncode()
            images = plistlib.loads(subprocess.check_output(['hdiutil', 'info', '-plist']))['images']
            owns_device = any(image.get('image-path') == str(artifact)
                              and any(entry.get('dev-entry') == device for entry in image.get('system-entities', []))
                              for image in images)
            if not owns_device:
                break
            if attempt == 4:
                result.check_returncode()
            time.sleep(attempt + 1)
    exe=destination/'Contents/MacOS'/app_name
elif sys.platform=='win32':
    assert os.environ.get('GITHUB_ACTIONS')=='true'
    destination=root/'installed'
    subprocess.run([str(artifact),'/S','/currentuser','/D='+str(destination)],check=True,timeout=240)
    exe=destination/(app_name+'.exe')
else: raise RuntimeError('Native runner required')
assert exe.is_file()
saved={'root':str(root),'exe':str(exe),'appId':'kr.mindex.app.test'}
state.write_text(json.dumps(saved))
print(str(exe))
