"""Offline build tool. Reconstruct exact installer bytes, never install it."""
import argparse
from contextlib import contextmanager, ExitStack
import gzip
import re
import hashlib
from pathlib import Path
import struct
import sys

MAGIC = b'MINDEX-D2'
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


def resource_map(resources):
    files = {}
    paths = [resources / 'app.asar']
    paths.extend(path for path in sorted((resources / 'shared-media-pack/blobs').glob('*'))
                 if re.fullmatch(r'[0-9a-f]{64}\.(mp3|mp4|m4a)', path.name))
    for path in paths:
        if path.is_symlink() or not path.is_file() or not path.resolve().is_relative_to(resources.resolve()):
            raise ValueError('Invalid base resource')
        files[hashlib.sha256(path.name.encode()).digest()] = path
    return files


def index(resources):
    result = {}
    for file_id, path in resource_map(resources).items():
        with path.open('rb') as src:
            offset = 0
            for data in blocks(src):
                result[hashlib.sha256(data).digest()] = file_id, offset, len(data)
                offset += len(data)
    return result


def reference(known, data):
    key = hashlib.sha256(data).digest()
    match = known.get(key)
    if match is None:
        return None
    file_id, offset, length = match
    return b'R' + file_id + struct.pack('>QI', offset, length) + key


def literal(data):
    return b'L' + struct.pack('>I', len(data)) + data


@contextmanager
def encoder(dest):
    with gzip.GzipFile(filename='', fileobj=dest, mode='wb', mtime=0, compresslevel=6) as out:
        out.write(MAGIC)
        yield out
        out.write(b'E')


def build(resources, src, dest):
    known = index(resources)
    digest = hashlib.sha256()
    reused = total = 0
    with encoder(dest) as out:
        for data in blocks(src):
            digest.update(data)
            total += len(data)
            ref = reference(known, data)
            if ref:
                reused += len(data)
            out.write(ref or literal(data))
    return digest.hexdigest(), total, reused


def restore(resources, patch, expected, size, dest=None):
    files = resource_map(resources)
    handles = {}
    digest = hashlib.sha256()
    total = 0
    with ExitStack() as stack, gzip.GzipFile(fileobj=patch, mode='rb') as src:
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
                file_id = read(32)
                offset, length = struct.unpack('>QI', read(12))
                key = read(32)
                if file_id not in files:
                    raise ValueError('Missing base data, use full installer')
                if file_id not in handles:
                    handles[file_id] = stack.enter_context(files[file_id].open('rb'))
                base = handles[file_id]
                if not 0 < length <= LIMIT or offset > 2**53 - length:
                    raise ValueError('Invalid reference')
                base.seek(offset)
                data = base.read(length)
                if len(data) != length or hashlib.sha256(data).digest() != key:
                    raise ValueError('Missing base data or changed block')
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
    stream = path.open('x+b')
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
    # Plan offsets only. Never buffer the full installer or compress a rejected one.
    remaining = budget
    digest = hashlib.sha256()
    plan = []
    size = 0
    with candidate.open('rb') as src:
        for data in blocks(src):
            ref = reference(known, data)
            if ref is None:
                remaining -= len(data)
                if remaining < 0:
                    return None
            plan.append(ref or (size, len(data)))
            digest.update(data)
            size += len(data)
        sha = digest.hexdigest()
        patch = candidate.with_name(candidate.name + '.from-' + base_version + '.delta')
        with exclusive_output(patch) as dest:
            with encoder(dest) as out:
                for item in plan:
                    if isinstance(item, bytes):
                        out.write(item)
                    else:
                        offset, length = item
                        src.seek(offset)
                        out.write(literal(src.read(length)))
            if dest.tell() <= budget:
                dest.seek(0)
                restore(resources, dest, sha, size)
                return patch, sha, size
    patch.unlink()
    return None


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
