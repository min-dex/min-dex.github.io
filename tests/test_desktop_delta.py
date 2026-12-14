"""No real desktop, archives, profiles or network required."""
import hashlib
import io
from pathlib import Path
import random
import sys
import subprocess
import tempfile
import unittest
from unittest.mock import patch as mock_patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
try:
    import desktop_delta as delta
finally:
    sys.path.pop(0)


class DesktopDelta(unittest.TestCase):
    def test_shifted_scores_changed_track_missing_pack_and_integrity(self):
        with tempfile.TemporaryDirectory() as folder:
            resources = Path(folder)
            media = resources / 'shared-media-pack/blobs'
            media.mkdir(parents=True)
            rand = random.Random(83)
            score = rand.randbytes(3 * delta.LIMIT)
            video = rand.randbytes(2 * delta.LIMIT)
            (resources / 'app.asar').write_bytes(b'old' + score)
            blob = media / (hashlib.sha256(video).hexdigest() + '.mp4')
            blob.write_bytes(video)
            raw = b'new header' + score + b'new track' + video + b'end'
            patch = io.BytesIO()
            sha, size, reused = delta.build(resources, io.BytesIO(raw), patch)
            self.assertEqual((sha, size), (hashlib.sha256(raw).hexdigest(), len(raw)))
            self.assertGreater(reused, len(raw) * .8)
            self.assertLess(len(patch.getvalue()), len(raw) * .25)
            out = io.BytesIO()
            with mock_patch.object(delta, 'index', side_effect=AssertionError('full scan')):
                delta.restore(resources, io.BytesIO(patch.getvalue()), sha, size, out)
            self.assertEqual(out.getvalue(), raw)
            for digest, length in [('0' * 64, size), (sha, size - 1), (sha, size + 1)]:
                with self.assertRaises(ValueError):
                    delta.restore(resources, io.BytesIO(patch.getvalue()), digest, length)
            with self.assertRaises(EOFError):
                delta.restore(resources, io.BytesIO(patch.getvalue()[:-5]), sha, size)
            blob.write_bytes(bytes(len(video)))
            with self.assertRaisesRegex(ValueError, 'Missing base'):
                delta.restore(resources, io.BytesIO(patch.getvalue()), sha, size)
            blob.unlink()
            with self.assertRaisesRegex(ValueError, 'Missing base'):
                delta.restore(resources, io.BytesIO(patch.getvalue()), sha, size)

    def test_failed_output_cleanup_does_not_overwrite(self):
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / 'app.tar'
            with self.assertRaises(ValueError):
                with delta.exclusive_output(output) as stream:
                    stream.write(b'partial')
                    raise ValueError('mismatch')
            self.assertFalse(output.exists())
            output.write_bytes(b'original')
            with self.assertRaises(FileExistsError):
                with delta.exclusive_output(output):
                    self.fail('must not overwrite')
            self.assertEqual(output.read_bytes(), b'original')

    def test_installer_transport_matches_desktop_decoder(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            rng = random.Random(52)
            base = rng.randbytes(delta.LIMIT * 3)
            media = rng.randbytes(delta.LIMIT * 2)
            (root / 'app.asar').write_bytes(base)
            blobs = root / 'shared-media-pack/blobs'
            blobs.mkdir(parents=True)
            (blobs / (hashlib.sha256(media).hexdigest() + '.mp4')).write_bytes(media)
            installer = root / 'test.dmg'
            installer.write_bytes(b'prefix' + base + media + b'end')
            path, sha, size = delta.installer_patch(root, installer, '1.2.18')
            self.assertEqual(sha, hashlib.sha256(installer.read_bytes()).hexdigest())
            self.assertEqual(size, installer.stat().st_size)
            subprocess.run(['node', str(Path(__file__).with_name('verify_installer_delta.cjs')),
                            str(root), str(path), str(size), sha], check=True)
            other = root / 'new.exe'
            other.write_bytes(rng.randbytes(delta.LIMIT))
            self.assertIsNone(delta.installer_patch(root, other, '1.2.18'))
            self.assertFalse(list(root.glob('new.exe.*')))

    def test_preflight_reuses_blocks_and_emits_identical_patch(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            original = random.Random(413).randbytes(4 * delta.LIMIT)
            (root / 'app.asar').write_bytes(original)
            candidate = root / 'sample.dmg'
            raw = b'prefix' + original + b'suffix'
            candidate.write_bytes(raw)
            reference = io.BytesIO()
            sha, size, reused = delta.build(root, io.BytesIO(raw), reference)
            reads = []
            original_open = Path.open

            def tracked(path, *args, **kwargs):
                stream = original_open(path, *args, **kwargs)
                if path == candidate:
                    read = stream.read

                    def measure(*args):
                        block = read(*args)
                        reads.append(len(block))
                        return block
                    stream.read = measure
                return stream

            with mock_patch.object(Path, 'open', tracked):
                patch, got_sha, got_size = delta.installer_patch(root, candidate, '1.2.18')
            self.assertEqual((sha, size), (got_sha, got_size))
            self.assertEqual(patch.read_bytes(), reference.getvalue())
            self.assertEqual(sum(reads), size + (size - reused))
            patch.unlink()
            with mock_patch.object(delta, 'restore', side_effect=ValueError('bad output')):
                with self.assertRaisesRegex(ValueError, 'bad output'):
                    delta.installer_patch(root, candidate, '1.2.18')
            self.assertFalse(patch.exists())

    def test_no_delimiter_boundaries(self):
        raw = bytes(delta.LIMIT * 2 + 1)
        self.assertEqual([len(b) for b in delta.blocks(io.BytesIO(raw))], [delta.LIMIT, delta.LIMIT, 1])


if __name__ == '__main__':
    unittest.main()
