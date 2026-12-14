"""Offline build tool. Reconstruct exact installer bytes, never install it."""
import argparse
from contextlib import contextmanager
import gzip
import hashlib
from pathlib import Path
import struct
import sys

MAGIC = b'MINDEX-D1'
LIMIT = 1024 * 1024


def blocks(stream):
    # Re-synchronise after an ASAR header or file length changes. The delimiter
    # selects boundaries only. A complete SHA-256 match is required for reuse.
    buf = b''
    while True:
        incoming = stream.read(LIMIT)
        buf += incoming
        start = 0
        while start < len(buf):
            end = buf.find(b'\x37\x83', start + 8192, start + LIMIT)
            if end < 0 and len(buf) - start < LIMIT and incoming:
                break
            stop = start + LIMIT if end < 0 else end + 2
            yield buf[start:stop]
            start = stop
        if not incoming:
            return
        buf = buf[start:]


def index(resources):
    result = {}
    paths = [resources / 'app.asar', *sorted((resources / 'shared-media-pack/blobs').glob('*'))]
    for path in paths:
        if path.is_symlink() or not path.is_file() or not path.resolve().is_relative_to(resources.resolve()):
            raise ValueError('Invalid base resource')
        with path.open('rb') as src:
            offset = 0
            for data in blocks(src):
                result[hashlib.sha256(data).digest()] = path, offset, len(data)
                offset += len(data)
    return result


def build(resources, src, dest, known=None):
    if known is None:
        known = index(resources)
    digest = hashlib.sha256()
    reused = total = 0
    with gzip.GzipFile(filename='', fileobj=dest, mode='wb', mtime=0, compresslevel=6) as out:
        out.write(MAGIC)
        for data in blocks(src):
            digest.update(data)
            total += len(data)
            key = hashlib.sha256(data).digest()
            if key in known:
                out.write(b'R' + key)
                reused += len(data)
            else:
                out.write(b'L' + struct.pack('>I', len(data)) + data)
        out.write(b'E')
    return digest.hexdigest(), total, reused


def restore(resources, patch, expected, size, dest=None):
    known = index(resources)
    digest = hashlib.sha256()
    total = 0
    with gzip.GzipFile(fileobj=patch, mode='rb') as src:
        def read(n):
            data = src.read(n)
            if len(data) != n:
                raise ValueError('Truncated delta')
            return data

        if read(len(MAGIC)) != MAGIC:
            raise ValueError('Unknown format')
        while True:
            tag = read(1)
            if tag == b'E':
                break
            if tag == b'R':
                key = read(32)
                if key not in known:
                    raise ValueError('Missing base data, use full installer')
                path, offset, length = known[key]
                with path.open('rb') as base:
                    base.seek(offset)
                    data = base.read(length)
                if hashlib.sha256(data).digest() != key:
                    raise ValueError('Base changed during reconstruction')
            elif tag == b'L':
                length, = struct.unpack('>I', read(4))
                if not 0 < length <= LIMIT:
                    raise ValueError('Invalid length')
                data = read(length)
            else:
                raise ValueError('Invalid record')
            total += len(data)
            if total > size:
                raise ValueError('Archive too large')
            digest.update(data)
            if dest is not None:
                dest.write(data)
        if src.read(1) or total != size or digest.hexdigest() != expected:
            raise ValueError('Archive mismatch')


@contextmanager
def exclusive_output(path):
    stream = path.open('xb')
    try:
        with stream:
            yield stream
    except BaseException:
        path.unlink(missing_ok=True)
        raise


def installer_patch(resources, candidate, base_version):
    """Only transport exact installer bytes when at least 20% can be reused."""
    known = index(resources)
    budget = candidate.stat().st_size * 4 // 5
    remaining = budget
    with candidate.open('rb') as src:
        for data in blocks(src):
            if hashlib.sha256(data).digest() not in known:
                remaining -= len(data)
                if remaining < 0:
                    return None
    patch = candidate.with_name(candidate.name + '.from-' + base_version + '.delta')
    with candidate.open('rb') as src, exclusive_output(patch) as out:
        sha, size, reused = build(resources, src, out, known)
    if patch.stat().st_size > budget:
        patch.unlink()
        return None
    with patch.open('rb') as stream:
        restore(resources, stream, sha, size)
    return patch, sha, size


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('resources', type=Path)
    parser.add_argument('patch', type=Path)
    parser.add_argument('--verify', nargs=2, metavar=('SHA256', 'SIZE'))
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    if args.verify:
        sha, length = args.verify
        with args.patch.open('rb') as patch:
            if args.output:
                with exclusive_output(args.output) as out:
                    restore(args.resources, patch, sha, int(length), out)
            else:
                restore(args.resources, patch, sha, int(length))
            print('Verified', sha, length)
    elif args.output:
        parser.error('--output requires --verify')
    else:
        with exclusive_output(args.patch) as patch:
            print(*build(args.resources, sys.stdin.buffer, patch))
