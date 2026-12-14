"""No real desktop, archives, profiles or network required."""
import hashlib
import io
from pathlib import Path
import random
import sys
import tempfile
import unittest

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
            blob = media / 'sample.mp4'
            blob.write_bytes(video)
            raw = b'new header' + score + b'new track' + video + b'end'
            patch = io.BytesIO()
            sha, size, reused = delta.build(resources, io.BytesIO(raw), patch)
            self.assertEqual((sha, size), (hashlib.sha256(raw).hexdigest(), len(raw)))
            self.assertGreater(reused, len(raw) * .8)
            self.assertLess(len(patch.getvalue()), len(raw) * .25)
            out = io.BytesIO()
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

    def test_no_delimiter_boundaries(self):
        raw = bytes(delta.LIMIT * 2 + 1)
        self.assertEqual([len(b) for b in delta.blocks(io.BytesIO(raw))], [delta.LIMIT, delta.LIMIT, 1])


if __name__ == '__main__':
    unittest.main()
