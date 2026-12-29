"""Mirror a pending Zorin review to Mac, without taking ownership of its job."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
from urllib.error import HTTPError

from mission_qa import review_patch

REVIEWS = '/ide-task-bridge/mission-reviews'
ZORIN_TREES = '.codex/worktrees/mos-mission'
MAX_PATCH = 10 * 1024 * 1024


def git(path, *args, data=None):
    return subprocess.run(['git', *args], cwd=path, input=data, capture_output=True,
                          env={**os.environ, 'GIT_TERMINAL_PROMPT': '0'},
                          check=True, timeout=60).stdout


def download(review):
    # SSH interprets the remote argv as shell text. Only the validated UUID and SHA vary.
    path = ZORIN_TREES + '/ide-' + review['jobId']
    args = ['ssh', '-T', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=6', 'zorin',
            'git', '-C', path, '-c', 'core.quotePath=false', 'diff', '--binary',
            '--no-ext-diff', '--no-renames']
    # A Zorin worker from before --full-index may still have a pending receipt.
    for options in (['--full-index'], []):
        command = [*args, *options, review['baseCommit'], '--']
        patch = subprocess.run(command, stdin=subprocess.DEVNULL, capture_output=True, check=True, timeout=45).stdout
        if not patch or len(patch) > MAX_PATCH:
            break
        if hashlib.sha256(patch.strip()).hexdigest() == review['patchHash']:
            return patch
    raise RuntimeError('Zorin patch differs from review or exceeds size limit')


def receive_review(repo, review, api):
    job = review['jobId']
    report = review['reportId']
    base = review['baseCommit']
    if (type(report) is not int or report < 1
            or not re.fullmatch(r'[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}', job)
            or not re.fullmatch('[0-9a-f]{40}', base)
            or not re.fullmatch('[0-9a-f]{64}', review['patchHash'])
            or not review['sourceVersion'] or not review['planVersion']
            or not 1 <= len(review['changedFiles']) <= 100):
        raise RuntimeError('Invalid Mission review')
    output = repo / 'output'
    output.mkdir(exist_ok=True)
    target = output / f'mission-review-{report}-{job}'
    if target.resolve() != target:
        raise RuntimeError('Unexpected review location')
    if target.exists():
        # Never replace a reviewer's edits or advertise them as freshly transferred.
        marker = target / '.git/mission-review.json'
        if marker.is_file() and json.loads(marker.read_text()) == review:
            return
        raise RuntimeError('Review destination already in use')

    patch = download(review)
    with tempfile.TemporaryDirectory(dir=output, prefix='.mission-transfer-') as folder:
        draft = Path(folder) / 'draft'
        git(repo, 'clone', '--quiet', '--local', '--no-checkout', '--', str(repo), str(draft))
        if subprocess.run(['git', 'cat-file', '-e', base + '^{commit}'], cwd=draft,
                          capture_output=True, timeout=10).returncode:
            git(repo, 'fetch', '--no-tags', 'origin', 'main')
            git(draft, 'fetch', '--no-tags', 'origin', base)
        git(draft, 'checkout', '--quiet', '--detach', base)
        git(draft, 'apply', '--index', '--whitespace=nowarn', '-', data=patch)
        names = git(draft, 'diff', '--cached', '--name-only', '-z', 'HEAD').decode().rstrip('\0').split('\0')
        if (sorted(names) != sorted(review['changedFiles'])
                or review_patch(draft, review['patchHash'], staged=True) != patch
                or git(draft, 'diff', '--no-ext-diff', '--name-only', '-z')):
            raise RuntimeError('Mac checkout differs from review')
        if review not in api(REVIEWS):
            raise RuntimeError('Review changed during transfer')
        (draft / '.git/mission-review.json').write_text(json.dumps(review, ensure_ascii=False, indent=2))
        draft.rename(target)
    print('Mission review ready:', target, flush=True)


def sync_reviews(repo, api, log_failure):
    try:
        reviews = api(REVIEWS)
    except HTTPError as error:
        if error.code == 404:  # Bridge upgraded after the worker.
            return
        raise
    for review in reviews:
        try:
            receive_review(repo, review, api)
        except Exception as error:
            log_failure('Mission review ' + str(review.get('reportId')), error)
