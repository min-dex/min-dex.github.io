import unittest
from stage_ready import wait_ready, probe
from unittest.mock import patch
from subprocess import CompletedProcess


class ReadyTest(unittest.TestCase):
    def run_probe(self, codes):
        statuses = iter(codes)
        return wait_ready('https://mindex-kr-check-0123456789ab.example.workers.dev',
                          'http://127.0.0.1:8700', lambda *_: next(statuses), lambda _: None)

    def test_stop_only_after_three_successes(self):
        self.assertEqual(self.run_probe([404, 204, 204, 500, 0, 204, 204, 204]), 8)

    def test_first_read_percentiles_and_hidden_network_timings(self):
        from pages_bench import report
        from io import StringIO
        from contextlib import redirect_stdout
        output = StringIO()
        def sample(ms, first):
            timing = dict(end=ms, send=2, headers=50, connectStart=3, connectEnd=12,
                          requestStart=20, responseStart=first, responseEnd=80)
            return ms, dict(entry='TEST', db=['TEST'], ms=5, timing=timing)
        with redirect_stdout(output):
            report('test', 0, [sample(n, 45) for n in range(101, 120)] + [sample(1001, 0)])
        text = output.getvalue()
        self.assertIn('over 1s 1', text)
        self.assertIn('total 20 median 110.5 p95 119', text)
        self.assertIn('connect_including_tls 19 median 9', text)
        self.assertIn('body_transfer 19 median 35', text)

    def test_pages_package(self):
        from pages_bench import prepare
        from pathlib import Path
        import tempfile
        import json
        origin = 'http://127.0.0.1:8800'
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            proof = 'Bearer ' + 'a'*64
            ids = ['fixture-%d' % i for i in range(43)]
            name = prepare(folder, origin, ids, proof)
            self.assertEqual(wait_ready('https://'+name+'.pages.dev', origin,
                                        lambda *_: 204, lambda _: None), 3)
            self.assertEqual([f.name for f in (folder/'dist').iterdir()], ['_worker.js'])
            config = (folder/'wrangler.json').read_text()
            self.assertNotIn(proof, config)
            self.assertNotIn(ids[0], config)
            self.assertEqual([x['binding'] for x in json.loads(config)['d1_databases']], ['APP'])
            with self.assertRaises(ValueError):
                wait_ready('https://'+name+'.pages.dev.example.org', origin)

    def test_window_applies_once(self):
        delays = []
        wait_ready('https://mindex-kr-check-0123456789ab.example.workers.dev',
                   'http://127.0.0.1:8700', lambda *_: 204, delays.append)
        self.assertEqual(delays, [120, 0.5, 0.5])

    @patch('stage_ready.subprocess.run')
    def test_route_identity(self, run):
        origin = 'http://127.0.0.1:8700'
        for code in (404, 500):
            run.return_value = CompletedProcess([], 0, f'HTTP/2 {code}\n')
            self.assertEqual(probe('https://example.invalid', origin), code)
        run.return_value = CompletedProcess([], 0, 'HTTP/2 204\n')
        with self.assertRaises(RuntimeError):
            probe('https://example.invalid', origin)
        run.return_value = CompletedProcess([], 0, 'HTTP/2 204\nx-test-path: ready\n'
                                             'access-control-allow-origin: ' + origin + '\n')
        self.assertEqual(probe('https://example.invalid', origin), 204)

    def test_deny_and_timeout(self):
        for code in (401, 403, 429):
            with self.assertRaises(RuntimeError):
                self.run_probe([code])
        with self.assertRaises(TimeoutError):
            self.run_probe([404] * 60)
        with self.assertRaises(ValueError):
            wait_ready('https://example.invalid', 'http://127.0.0.1:8700')


if __name__ == '__main__':
    unittest.main()
