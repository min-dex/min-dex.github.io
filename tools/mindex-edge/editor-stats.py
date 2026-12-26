"""Summarize editor-bench.py logs without recording any bulletin contents."""
import json
import math
import re
import statistics
import sys
from collections import defaultdict

groups = defaultdict(list)
for path in sys.argv[1:]:
    with open(path) as stream:
        for line in stream:
            if not line.startswith('['):
                continue
            index, seen, reads, end, writes = json.loads(line)
            _, start, finish, timing = next(r for r in writes if r[0] == 'mindex_bulletins')
            values = {k: float(v) for k,v in re.findall(r'(\w+);dur=([.\d]+)',timing)}
            _, query, received, _ = next(r for r in reads if r[0] == 'get_bulletin_editor_v1')
            # Classify by measured operations rather than iteration order.
            mode = 'relay' if 'relay' in values else ('original' if 'worship' in values else 'combined')
            groups[mode].append(dict(
                total=end, save=finish-start, worker=values['worker'],
                checks=values.get('bulletin',0)+values.get('worship',0),
                prepare=values['prepare'], commit=values['commit'],
                batchSql=values['prepareSql']+values['commitSql'],
                relay=values.get('relay',0),
                transportAndProxy=finish-start-values['worker']-values.get('relay',0),
                noticeFromStart=seen,noticeMinusResponse=seen-finish, wait=query-seen, fetch=received-query,
                frame=end-received, afterNotice=end-seen,
            ))

for mode, samples in groups.items():
    print(mode,len(samples),'median p95 max >1000ms')
    for stage in samples[0]:
        times = sorted(row[stage] for row in samples)
        print(stage,round(statistics.median(times),2),round(times[math.ceil(.95*len(times))-1],2),
              round(times[-1],2),sum(t>1000 for t in times))
