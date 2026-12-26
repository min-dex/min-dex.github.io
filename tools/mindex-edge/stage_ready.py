"""Wait for a fresh test route before opening an isolated Mindex app.

The probe sends no credentials and reads no D1 rows. No network at import time.
"""
import re
import subprocess
import sys
import time

PATH = '/rest/v1/rpc/get_single_praise_records_v1'


def probe(url, origin):
    response = subprocess.run(
        ['curl', '--silent', '--dump-header', '-', '--output', '/dev/null', '--max-time', '5', '-X', 'OPTIONS',
         '-H', 'Origin: ' + origin, '-H', 'Access-Control-Request-Method: POST',
         url + PATH], capture_output=True, text=True, timeout=7)
    head = response.stdout.lower().strip().split('\n\n')[-1]
    status = re.findall(r'^http/\S+ (\d{3})', head, re.M)
    if response.returncode or not status:
        return 0
    code = int(status[-1])
    if code == 204 and (not re.search(r'^x-test-path: ready$', head, re.M)
                        or 'access-control-allow-origin: ' + origin + '\n' not in head + '\n'):
        raise RuntimeError('Unexpected staging response')
    return code


def wait_ready(url, origin, check=probe, pause=time.sleep, timeout=180):
    if not re.fullmatch(r'https://mindex-kr-route-[a-f0-9]{12}\.pages\.dev', url) and not re.fullmatch(r'https://mindex-kr-check-[a-f0-9]{12}\.[a-z0-9-]+\.workers\.dev', url):
        raise ValueError('Expected a transient Mindex test worker')
    if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]{1,5}', origin):
        raise ValueError('Expected a loopback app')
    start = time.monotonic()
    # Three early 204 replies did not mean all edges had the new route.
    # Apply the propagation window once on deployment, never on app launch.
    pause(120)
    streak = 0
    for attempt in range(60):
        if time.monotonic() - start >= timeout:
            break
        code = check(url, origin)
        if code not in (0, 204, 404, 500, 502, 503, 504):
            raise RuntimeError(f'Unexpected status {code}')
        streak = streak + 1 if code == 204 else 0
        if streak == 3:
            return attempt + 1
        pause(0.5 if attempt < 15 else 2)
    raise TimeoutError('Cloudflare staging route not ready')


if __name__ == '__main__':
    print(wait_ready(*sys.argv[1:]))
