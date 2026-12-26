"""Optional contract check. Requires PyYAML, openapi-spec-validator and jsonschema."""
import json
from pathlib import Path
import re
import subprocess
import sys

import yaml
from jsonschema import Draft202012Validator
from openapi_spec_validator import validate

root = Path(__file__).parent
spec = yaml.safe_load((root / 'openapi.yaml').read_text())
validate(spec)
samples = subprocess.check_output(['node', str(root / 'test.mjs'), '--samples'], text=True).splitlines()
if len(sys.argv)>1:
    samples += subprocess.check_output(['node', str(root / 'edge/test.mjs'), sys.argv[1], '--samples'], text=True).splitlines()
operations = {(method, path) for path, routes in spec['paths'].items()
              for method in routes if method in ('get', 'post')}
covered = set()
for line in samples:
    sample = json.loads(line)
    method = sample['method'].lower()
    path, = [p for p in spec['paths'] if re.fullmatch(
        re.sub(r'\{[^}]+\}', '[^/]+', p), sample['path'].split('?')[0])]
    responses = spec['paths'][path][method]['responses']
    response = responses.get(str(sample['status']), responses.get('default'))
    if '$ref' in response:
        response = spec['components']['responses'][response['$ref'].split('/')[-1]]
    schema = response['content'][sample['type']]['schema']
    Draft202012Validator({'components': spec['components'], **schema}).validate(sample['body'])
    if sample['status'] < 300:
        covered.add((method, path))
if operations != covered:
    raise ValueError(operations - covered)
print(f'PASS OpenAPI, {len(covered)} operations, {len(samples)} responses')
