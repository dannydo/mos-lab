"""mOS Mission worker for Mac and Zorin."""
import concurrent.futures
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import threading
import time
from urllib.error import HTTPError
from urllib.request import build_opener, HTTPRedirectHandler, Request

import control
from mission_acceptance import independent_review
from mission_qa import Diagnostic, MAX_REPAIRS, repair_prompt, repair_reason, run_checked, verified_tests, resume_draft, review_patch
from codex_runner import CODEX, Codex, provisioning_failure
from mission_transfer import sync_reviews
NODE = control.HOST
WORKER = 'danny-' + NODE.lower() + '-codex'

os.umask(0o077)
HOME = Path.home()
STATE = HOME / '.local/state/mos-codex-mission'
TREES = HOME / '.codex/worktrees/mos-mission'
SECRETS = HOME / '.gemini/antigravity/secrets'
KEY = re.compile(r'MOS-(BUG|FEAT)-[0-9]+')
UUID = re.compile(r'[0-9a-f-]{36}')
GIT_LOCK = threading.Lock()
POLL = 15


def read_env(file):
    if file.is_symlink() or file.stat().st_mode & 0o077:
        raise PermissionError('Insecure worker configuration')
    return dict(line.split('=', 1) for line in file.read_text().splitlines() if '=' in line)


config = read_env(SECRETS / 'mos-ag-task-provisioner.env')
CAN_REVIEW = bool(config.get('MOS_BUG_AGENT_TOKEN'))
REPO = Path(config['MOS_AG_PROVISIONER_REPOSITORY'])
API = config['MOS_AG_PROVISIONER_API_URL'].rstrip('/')
if API != 'https://api.lab.masteros.app/api':
    raise ValueError('Unexpected mOS API')


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def api(path, body=None):
    if path.startswith('/agent/'):
        token = config['MOS_BUG_AGENT_TOKEN']
    else:
        token = read_env(SECRETS / 'mos-ag-task-bridge.env')['MOS_AG_TASK_BRIDGE_TOKEN']
    headers = {'Authorization': 'Bearer ' + token, 'Accept': 'application/json',
               'X-AG-Provisioner-ID': WORKER, 'X-IDE-Provisioner-ID': WORKER,
               'X-Execution-Engine': 'AG', 'Content-Type': 'application/json'}
    data = None if body is None else json.dumps(body).encode()
    req = Request(API + path, headers=headers, data=data)
    with build_opener(NoRedirect).open(req, timeout=15) as response:
        return json.load(response)['data']


def log_failure(label, err):
    message = type(err).__name__
    if isinstance(err, HTTPError):
        message += f' HTTP {err.code}'
    elif isinstance(err, (RuntimeError, TimeoutError)):
        message += ' ' + str(err)[:140]
    elif isinstance(err, subprocess.CalledProcessError):
        message += f' {err.cmd[0]} exit {err.returncode}'
    print(label, message, flush=True)


def save(path, data):
    temp = path.with_suffix('.tmp')
    temp.write_text(json.dumps(data, ensure_ascii=False, indent=2))
    temp.replace(path)


def run(cwd, *args, timeout=50):
    return subprocess.run(args, cwd=cwd, capture_output=True, env={**os.environ, 'GIT_TERMINAL_PROMPT': '0'},
                          timeout=timeout, check=True).stdout.decode().strip()


def checkout(path, branch=None):
    with GIT_LOCK:
        if not path.exists():
            run(REPO, 'git', 'fetch', 'origin', 'main')
            options = ['-b', branch] if branch else ['--detach']
            run(REPO, 'git', 'worktree', 'add', *options, str(path), 'origin/main')
        if (path.is_symlink() or run(path, 'git', 'rev-parse', '--show-toplevel') != str(path)
                or Path(run(path, 'git', 'rev-parse', '--path-format=absolute', '--git-common-dir')) != REPO / '.git'
                or run(path, 'git', 'branch', '--show-current') != (branch or '')):
            raise RuntimeError('Unexpected worktree identity')
        return run(path, 'git', 'rev-parse', 'HEAD')


def prepare(path):
    # Never copy the developer's .env or share writable build output across tickets.
    for args in (['install', '--prefer-offline', '--frozen-lockfile', '--ignore-scripts', '--package-import-method=copy'],
                 ['--filter', '@mos-lab/shared', 'build'], ['--filter', '@mos-lab/api', 'prisma:generate']):
        run(path, 'pnpm', *args, timeout=420)


def details(key):
    if not KEY.fullmatch(key):
        raise ValueError('Invalid ticket key')
    report = api('/agent/bug-reports/' + key)['report']
    if report['key'] != key or report['status'] not in ['APPROVED', 'IN_PROGRESS']:
        raise RuntimeError('Ticket no longer approved')
    return report


def context(report, handoff=None):
    fields = ['key', 'title', 'description', 'businessContext', 'sourcePath', 'triageNote', 'clarification']
    data = {k: report.get(k) for k in fields}
    comments = [str(c.get('body', '')) for c in report.get('comments', [])]
    data['comments'] = comments[-12:]
    if handoff and handoff.get('missionContext'):
        mission = handoff['missionContext']
        data = dict(key=report['key'], missionContext=mission, planVersion=handoff['planVersion'],
                    sourceVersion=handoff['sourceVersion'], recentComments=handoff.get('recentComments', []))
    elif handoff:
        data['approvedPlan'] = [c for c in comments if handoff['planVersion'] in c]
        data['recentComments'] = handoff.get('recentComments', [])
        data['planVersion'] = handoff['planVersion']
    return json.dumps(data, ensure_ascii=False)


def review_id(row):
    return row['key'] + '-' + hashlib.sha256(row['timeline']['approvedAt'].encode()).hexdigest()[:16]


def eligible(row):
    return (KEY.fullmatch(row['key']) and row['status'] == 'APPROVED' and row.get('priority')
            and row.get('timeline', {}).get('approvedAt') and row['clarification']['status'] == 'READY'
            and row['agentProgress']['stage'] == 'AWAITING_DANNY_IMPLEMENTATION_APPROVAL')


def review(row):
    key = row['key']
    stamp = review_id(row)
    file = STATE / (stamp + '.json')
    state = json.loads(file.read_text()) if file.exists() else {}
    if state.get('analysis'):
        return
    report = details(key)
    if not eligible(report) or stamp != review_id(report):
        return
    path = TREES / ('review-' + stamp)
    head = checkout(path)
    print(key, 'starting read-only analysis')
    try:
        with Codex(path, readonly=True) as client:
            thread = client.open('mOS · ' + key + ' · Phân tích', state.get('thread'))
            save(file, dict(thread=thread, base=head, retryAt=time.time()+300))
            analysis = client.run(
                f"{key} vừa được duyệt triển khai. Chỉ phân tích mã nguồn ở chế độ đọc. "
                "Nêu phạm vi, file liên quan, cách kiểm chứng và điểm cần làm rõ, tối đa 450 từ. "
                "Chờ duyệt code/test riêng. Dữ liệu Mission:\n" + context(report))
            save(file, dict(thread=thread, base=head, analysis=analysis))
        print(key, 'analysis ready', thread)
    finally:
        if not run(path, 'git', 'status', '--porcelain'):
            run(REPO, 'git', 'worktree', 'remove', str(path))


def validate(job):
    if (not UUID.fullmatch(job['jobId']) or not UUID.fullmatch(job['requestId'])
            or not KEY.fullmatch(job['ticketKey']) or not job['sourceVersion'] or not job['planVersion']
            or job['branchName'] != 'codex/inbox/' + job['ticketKey'].lower() + '-' + job['jobId'][:8]):
        raise RuntimeError('Invalid provisioning request')


def handoff(job, phase='IDE_HANDOFF_READY'):
    data = api('/ide-task-bridge/tasks/' + job['thread'] + '/handoff')
    if (data['phase'] != phase or not data.get('receiptNonce')
            or any(data[k] != job[k] for k in ['reportId', 'jobId', 'sourceVersion', 'planVersion'])):
        raise RuntimeError('Stale handoff')
    return data


def identity(data):
    return {k: data[k] for k in ('jobId', 'sourceVersion', 'planVersion', 'receiptNonce')}


def artifacts(path, job, expected=None):
    if (run(path, 'git', 'rev-parse', 'HEAD') != job['base']
            or run(path, 'git', 'branch', '--show-current') != job['branchName']):
        raise RuntimeError('Worktree moved')
    run(path, 'git', 'add', '-N', '--', '.')
    files = run(path, 'git', '-c', 'core.quotePath=false', 'diff', '--name-only', 'HEAD').splitlines()
    if len(files) > 100 or any(re.search(r'(^|/)\.env|token|password|secret|api[_-]?key|\.\.', f, re.I)
                               or len(f) > 300 for f in files):
        raise RuntimeError('Patch needs manual review')
    patch = review_patch(path, expected)
    if patch is None:
        raise RuntimeError('Reviewed patch changed')
    return dict(changedFiles=files, baseCommit=job['base'], patchHash=hashlib.sha256(patch.strip()).hexdigest(),
                diffStat=run(path, 'git', 'diff', '--stat', 'HEAD')[:4000])


def qa_command(path, args):
    # Private loopback and Unix sockets for tsx and Chromium. Only the ticket is writable.
    box = [
        '/usr/bin/bwrap', '--unshare-all', '--die-with-parent', '--new-session', '--clearenv',
        '--ro-bind', '/usr', '/usr', '--symlink', 'usr/bin', '/bin',
        '--symlink', 'usr/lib', '/lib', '--symlink', 'usr/lib64', '/lib64',
        '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp', '--dir', '/tmp/qa',
        '--tmpfs', '/dev/shm',
    ]
    for item in ('/etc/ld.so.cache', '/etc/fonts', '/etc/passwd', '/etc/group', '/etc/hosts',
                 '/etc/nsswitch.conf', '/etc/localtime', '/etc/os-release', '/etc/ssl/certs',
                 '/var/cache/fontconfig'):
        if Path(item).exists():
            box += ['--ro-bind', item, item]
    for cache in ('ms-playwright', 'prisma'):
        directory = HOME / '.cache' / cache
        if directory.exists():
            box += ['--ro-bind', str(directory), '/tmp/qa/.cache/' + cache]
    env = dict(PATH='/usr/bin:/bin', HOME='/tmp/qa', LANG='C.UTF-8', CI='1',
               TURBO_TELEMETRY_DISABLED='1', NEXT_TELEMETRY_DISABLED='1',
               GIT_OPTIONAL_LOCKS='0', TURBO_CACHE_DIR='/tmp/qa/turbo')
    if args == ['pnpm', 'verify:quick']:
        # Forward the worker limit through Turbo. bwrap starts with an empty
        # environment, so only the QA variables above reach the test processes.
        env.update(TURBO_ENV_MODE='loose', VITEST_MAX_WORKERS='3', TURBO_CONCURRENCY='2')
    for key, value in env.items():
        box += ['--setenv', key, value]
    # UI contract uses the git diff. Mask repository config with empty stdin.
    git = str(REPO / '.git')
    return [*box, '--ro-bind', git, git, '--ro-bind-data', '0', git + '/config',
            '--bind', str(path), str(path), '--chdir', str(path), '--', *args]


def qa_run(path, args, timeout, check, diagnostic=None):
    if NODE == 'MAC':
        # Run the browser in a loopback-only sandbox with a minimal environment.
        profile = '(version 1)(allow default)(deny network-outbound)(allow network-outbound (remote ip "localhost:*") (remote unix-socket))'
        command = ['/usr/bin/sandbox-exec', '-p', profile, '/usr/bin/env', '-i',
                   'PATH=' + os.environ['PATH'], 'HOME=' + str(HOME), 'CI=1', *args]
    else:
        command = qa_command(path, args)
    return run_checked(command, path, timeout, check, diagnostic or Diagnostic(path))


def prepare_bcrypt(path, check):
    # install --ignore-scripts skips the native module. Build only bcrypt from local headers.
    probe = ['node', '-e', "require('./apps/api/node_modules/bcrypt')"]
    if qa_run(path, probe, 30, check) == 0:
        return
    rebuild = [
        '/usr/bin/env', 'CC=/usr/bin/gcc', 'CXX=/usr/bin/g++', 'npm_config_nodedir=/usr',
        'npm_config_build_from_source=true', f'npm_config_store_dir={HOME}/.local/share/pnpm/store',
        'pnpm', '--filter', '@mos-lab/api', 'rebuild', 'bcrypt',
    ]
    if qa_run(path, rebuild, 180, check) or qa_run(path, probe, 30, check):
        raise RuntimeError('QA bcrypt build failed')


def fresh_screenshot(path, width, since):
    image = path / 'output' / f'qa-{width}.png'
    if image.parent.is_symlink() or image.is_symlink() or not image.is_file():
        return False
    stat = image.stat()
    if stat.st_mtime_ns < since or stat.st_size < 100:
        return False
    with image.open('rb') as stream:
        header = stream.read(24)
        stream.seek(-12, os.SEEK_END)
        return (header.startswith(b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR')
                and int.from_bytes(header[16:20], 'big') == width
                and int.from_bytes(header[20:24], 'big') > 0
                and stream.read(8) == b'\x00\x00\x00\x00IEND')


def required_gates(key, files):
    gates = [(['pnpm', 'check:ui-contract'], 120, 'UI_CONTRACT'),
             (['pnpm', 'verify:quick'], 1200, 'VERIFY_QUICK')]
    if any(f.startswith('apps/web/') for f in files):
        gates.append((['node', f'output/{key.lower()}-playwright-visual.mjs'], 180, 'PLAYWRIGHT_VISUAL'))
    return gates


def worker_tests(path, gates, check):
    # Only worker-owned executions count for these exact commands.
    tests = []
    for args, timeout, gate in gates:
        started = time.time_ns()
        test = dict(command=' '.join(args), status='PASSED')
        try:
            diagnostic = Diagnostic(path)
            code = qa_run(path, args, timeout, check, diagnostic)
        except subprocess.TimeoutExpired:
            test.update(status='FAILED', failureCode=gate + '_TIMEOUT', failureSummary='Quá thời gian kiểm thử.')
        else:
            if code:
                cause, summary = diagnostic.failure or (gate + '_FAILED', f"{' '.join(args)} trả mã {code}.")
                test.update(status='FAILED', failureCode=cause, failureSummary=summary)
            elif gate == 'PLAYWRIGHT_VISUAL' and not all(
                    fresh_screenshot(path, width, started) for width in (1280, 390)):
                test.update(status='FAILED', failureCode='PLAYWRIGHT_EVIDENCE_MISSING',
                            failureSummary='Thiếu ảnh PNG mới ở chiều rộng 1280 hoặc 390.')
        tests.append(test)
    return tests


def verify_turn(client, path, job, result):
    diff = artifacts(path, job)
    gates = required_gates(job['ticketKey'], diff['changedFiles']) if NODE == 'ZORIN' else []
    if gates:
        # A workspace sandbox can refuse sockets. Re-run those exact checks in
        # the QA sandbox and retain the agent's attempts in the local job log.
        reserved = {' '.join(args) for args, _, _ in gates}
        attempts = result['tests']
        job['agentGateAttempts'] = [t for t in attempts if t['command'].strip() in reserved]
        result['tests'] = [t for t in attempts if t['command'].strip() not in reserved]
    issue = verified_tests(result, client.commands, diff['changedFiles'], NODE == 'ZORIN')
    if issue:
        code, summary = issue
        result['tests'] = [dict(command='mOS Codex verification', status='FAILED',
                                failureCode=code, failureSummary=summary)] + result['tests'][:7]
        return diff, False
    ok = True
    if gates:
        evidence = worker_tests(path, gates, lambda: handoff(job))
        if artifacts(path, job)['patchHash'] != diff['patchHash']:
            raise RuntimeError('Patch changed during verification')
        if any(test['status'] == 'PASSED' and 'playwright-visual.mjs' in test['command'] for test in evidence):
            diff['localReview'] = dict(screenshots=['output/qa-1280.png', 'output/qa-390.png'])
        result['tests'].extend(evidence)
        ok = all(test['status'] == 'PASSED' for test in evidence)
        if ok and any(t['status'] != 'PASSED' for t in job['agentGateAttempts']):
            result['risksAndRollback'] = ('Worker đã chạy lại thành công các lệnh bị lỗi trong sandbox Codex. '
                                          + result['risksAndRollback'])
    return diff, ok


def implement(client, path, job):
    key = job['ticketKey']
    data = handoff(job)
    # Mac is provisioned with the IDE bridge only. The active handoff supplies ticket comments.
    report = details(key) if CAN_REVIEW else dict(id=job['reportId'], key=key, title=job['title'],
                                                  description=data.get('description', ''))
    if report['id'] != job['reportId']:
        raise RuntimeError('Wrong report')
    mission = data.get('missionContext')
    if mission and (mission['nextAction'] != 'IMPLEMENT_AND_TEST' or not mission.get('approvedPlan')):
        raise RuntimeError('Missing current approved plan')
    if not job.get('prepared'):
        prepare(path)
        # Resolve against this ticket's clean base before restoring edits. Reuse on retries.
        lookup = path / 'scripts/mission-sources.ts'
        if mission and lookup.is_file() and not run(path, 'git', 'status', '--porcelain'):
            sources = subprocess.run(['node', '--import', 'tsx', str(lookup)], cwd=path,
                                     input=json.dumps(mission['intent']), text=True, capture_output=True,
                                     timeout=15, check=True)
            if json.loads(sources.stdout)['head'] != job['base']:
                raise RuntimeError('Worktree moved')
            job['missionSources'] = sources.stdout
        job['previousFailure'] = resume_draft(job, path, STATE, TREES)
        job['prepared'] = True
        save(job_file(job), job)
    if NODE == 'ZORIN':
        prepare_bcrypt(path, lambda: handoff(job))
        instructions = f"""Chạy 1–4 kiểm thử tập trung, ví dụ node --import tsx --test hoặc Vitest.
Trả command đúng nguyên văn đã chạy và status. Khắc phục lỗi trong phạm vi, ghi rõ bước thiếu.
Worker sẽ chạy pnpm check:ui-contract, pnpm verify:quick và Playwright sau lượt này.
Không tự chạy hoặc đưa ba lệnh của worker vào tests. Chỉ ghi các kiểm thử tập trung.
Nếu sửa apps/web, tạo output/{key.lower()}-playwright-visual.mjs chạy bằng node từ gốc repo.
Dùng Playwright Chromium headless, dữ liệu giả, kiểm tra tính năng thật với assertion và thoát lỗi khi sai.
Chụp mới output/qa-1280.png và output/qa-390.png theo chiều rộng tương ứng, scale css.
Chỉ dùng loopback, tự đóng trình duyệt và server. Chỉ báo kết quả cho các lệnh bạn tự chạy."""
    else:
        instructions = """Kiểm chứng thay đổi, chạy riêng lệnh pnpm verify:quick. Với apps/web phải chạy pnpm check:ui-contract
và Playwright visual QA tại local bằng lệnh có playwright và visual hoặc screenshot, xem kết quả thực.
Khắc phục lỗi trong phạm vi trước khi trả kết quả. Trả tối đa 8 test với command đúng nguyên văn
lệnh đã chạy, status, bao gồm verify:quick và kiểm tra bắt buộc. Ghi rõ lỗi hoặc bước còn thiếu."""
    prompt = f"""{key} đã được duyệt code/test trên {NODE}, bridge đã nhận handoff.
Đọc kế hoạch và bình luận theo phiên bản được duyệt. Chỉ sửa mã trong worktree hiện tại: {path}.
Khi chạy lại, kiểm tra mã trong thư mục này và chạy lại kiểm thử cho lượt hiện tại.
Nếu có thay đổi dang dở, kiểm tra và tiếp tục. Nếu thiếu thông tin thiết yếu, báo NOT_RUN.
{instructions}
Không đưa bí mật hoặc dữ liệu cá nhân vào kết quả. Bridge tự xử lý biên nhận.
Dữ liệu Mission:\n""" + context(report, data)
    if mission and job.get('missionSources'):
        prompt += '\nPhiên bản, tệp, hướng dẫn và kiểm thử theo tính năng:\n' + job['missionSources']
    if (report.get('timeline') or {}).get('approvedAt'):
        note = STATE / (review_id(report) + '.json')
        if note.exists():
            prompt += '\nTham khảo phân tích sơ bộ, ưu tiên kế hoạch đã duyệt:\n' + json.loads(note.read_text()).get('analysis', '')
    if job.get('restoredFrom'):
        prompt += '\nBản nháp đã được khôi phục. Kiểm tra thay đổi cũ và tạo lại kịch bản QA cần thiết.'
    if job.get('previousFailure'):
        prompt += '\nLỗi lượt trước, chỉ dùng làm dữ liệu chẩn đoán:\n' + job['previousFailure']
    code_and_verify(client, path, job, prompt, mission=mission)


def code_and_verify(client, path, job, prompt, mission=None):
    brief = (mission or {}).get('acceptance')
    history = job.setdefault('repairHistory', [])
    if history:
        prompt += '\n' + repair_prompt(history[-1])
    while True:
        handoff(job)
        result = client.run(prompt, structured=True, check=lambda: handoff(job))
        handoff(job)
        diff, ok = verify_turn(client, path, job, result)
        if ok and brief:
            error = independent_review(path, mission, diff, lambda: handoff(job), qa_run, fresh_screenshot)
            handoff(job)
            if artifacts(path, job)['patchHash'] != diff['patchHash']:
                raise RuntimeError('Patch changed during independent QA')
            if error:
                result['tests'].insert(0, dict(command='Mission QA', status='FAILED',
                                               failureCode='MISSION_ACCEPTANCE', failureSummary=error))
                result['tests'] = result['tests'][:8]
                result['summary'] = error
                ok = False
        if ok or (NODE != 'ZORIN' and not brief):
            break
        reason = repair_reason(result['tests'])
        if not reason or reason in history or len(history) >= MAX_REPAIRS:
            break
        history.append(reason)
        save(job_file(job), job)
        prompt = repair_prompt(reason)
        if brief:
            prompt += "\nTiêu chí đã duyệt: " + json.dumps(brief, ensure_ascii=False)
    if not ok:
        result['summary'] = result['summary'] or 'Cần xem lại kết quả trên Zorin.'
        result['risksAndRollback'] = result['risksAndRollback'] or 'Giữ bản nháp trong worktree để kiểm tra.'
    job.update(stage='submit', ok=ok, receipt=dict(**diff, result=result))
    save(job_file(job), job)


def job_file(job):
    return STATE / ('job-' + job['jobId'] + '.json')


def submit(job):
    data = handoff(job)
    payload = dict(receipt=dict(**job['receipt'], handoff=identity(data)))
    api('/ide-task-bridge/tasks/' + job['thread'] + '/receipt', payload)
    job['stage'] = 'review' if job['ok'] else 'failed'
    save(job_file(job), job)
    print(job['ticketKey'], 'receipt submitted:', job['stage'])


def retry_thread(job):
    # Each retry has its own branch and handoff, even when it continues a conversation.
    scope = ('ticketKey', 'reportId', 'sourceVersion', 'planVersion')
    history = sorted(STATE.glob('job-*.json'), key=lambda file: file.stat().st_mtime_ns, reverse=True)
    for file in history:
        prior = json.loads(file.read_text())
        if job.get('retryOfJobId') and prior.get('jobId') != job['retryOfJobId']:
            continue
        if any(prior.get(field) != job[field] for field in scope):
            continue
        if prior.get('stage') != 'failed':
            return None
        thread = prior.get('thread')
        if thread and UUID.fullmatch(thread):
            return thread
        return None
    return None


def execute(job):
    validate(job)
    path = TREES / ('ide-' + job['jobId'])
    file = job_file(job)
    provision = '/ide-task-bridge/provisioning/' + job['jobId']
    try:
        if job['stage'] == 'claim':
            failure_code = 'CODEX_WORKTREE_FAILED'
            job['base'] = checkout(path, job['branchName'])
            failure_code = None
        if job['stage'] in ('claim', 'binding', 'running'):
            with Codex(path) as client:
                key = job['ticketKey']
                if job['stage'] == 'claim':
                    existing = retry_thread(job)
                    job['thread'] = client.open('mOS · ' + key + ' · Code/test', existing)
                    # Only a fresh conversation needs a first turn to persist its id.
                    if not existing:
                        client.run('Đang chờ mOS cấp handoff. Chỉ trả lời OK, không dùng công cụ hoặc sửa tệp.')
                    job['stage'] = 'binding'
                    save(file, job)
                    api(provision + '/complete', dict(requestId=job['requestId'], taskId=job['thread']))
                else:
                    handoff(job)
                    client.open('mOS · ' + key, job['thread'])
                job['stage'] = 'running'
                save(file, job)
                print(key, 'bound', job['thread'])
                implement(client, path, job)
        if job['stage'] == 'submit':
            submit(job)
    except Exception as err:
        log_failure(job['ticketKey'] + ' ' + job['stage'], err)
        if job['stage'] == 'claim':
            api(provision + '/defer', dict(requestId=job['requestId'],
                                           failureCode=failure_code or provisioning_failure(err)))
            return
        if isinstance(err, HTTPError) and err.code == 409:
            job['stage'] = 'inactive'
            if job.get('ok'):
                # A lost submit response may already have advanced the review gate.
                job['stage'] = 'review'
        elif job['stage'] == 'running' and job.get('retries', 0) >= 2:
            job.update(stage='submit', ok=False, receipt=dict(
                changedFiles=[], diffStat=None, baseCommit=job['base'], patchHash='',
                result=dict(summary=f'Codex {NODE} gặp lỗi khi thực thi. Xem nhật ký của mos-codex-mission.',
                            tests=[dict(command='Codex execution', status='FAILED',
                                        failureCode='INFRA_WORKER', failureSummary='Worker gặp lỗi khi thực thi.')],
                            risksAndRollback='Giữ worktree cục bộ để kiểm tra.')))
        job['retries'] = job.get('retries', 0) + 1
        job['retryAt'] = time.time() + min(300, 20 * job['retries'])
        save(file, job)


def approved_commit(job):
    path = TREES / ('ide-' + job['jobId'])
    try:
        data = handoff(job, 'IDE_COMMIT_HANDOFF')
    except HTTPError as error:
        if error.code == 409:
            return
        raise
    receipt = job['receipt']
    review = (data.get('missionContext') or {}).get('review')
    if not receipt.get('patchHash'):
        raise RuntimeError('Missing reviewed patch')
    if review and (review['baseCommit'] != job['base'] or review['patchHash'] != receipt['patchHash']):
        raise RuntimeError('Reviewed patch changed')
    if run(path, 'git', 'branch', '--show-current') != job['branchName']:
        raise RuntimeError('Wrong commit branch')
    if run(path, 'git', 'rev-parse', 'HEAD') == job['base']:
        artifacts(path, job, receipt['patchHash'])
        run(path, 'git', 'add', '-A', '--', '.')
        if not review_patch(path, receipt['patchHash'], staged=True):
            raise RuntimeError('Staged patch changed')
        job['tree'] = run(path, 'git', 'write-tree')
        save(job_file(job), job)
        handoff(job, 'IDE_COMMIT_HANDOFF')
        message = job['ticketKey'] + ' ' + job['title'].replace('\n', ' ')[:140]
        run(path, 'git', 'commit', '-m', message, timeout=180)
    if (run(path, 'git', 'rev-parse', 'HEAD^') != job['base'] or
            run(path, 'git', 'rev-parse', 'HEAD^{tree}') != job.get('tree')):
        raise RuntimeError('Commit differs from approved tree')
    sha = run(path, 'git', 'rev-parse', 'HEAD')
    api('/ide-task-bridge/tasks/' + job['thread'] + '/commit-receipt',
        dict(receipt=dict(handoff=identity(data), commitSha=sha)))
    job['stage'] = 'committed'
    save(job_file(job), job)
    print(job['ticketKey'], 'approved local commit recorded', sha)


def schedule(pool, active, rows, can_take):
    for key, future in list(active.items()):
        if future.done():
            del active[key]
            try:
                future.result()
            except Exception as err:
                log_failure(key, err)
    by_key = {row['key']: row for row in rows}
    for file in STATE.glob('job-*.json'):
        job = json.loads(file.read_text())
        key = job['ticketKey']
        if key in active or 'commit-'+job['jobId'] in active or time.time() < job.get('retryAt', 0):
            continue
        if job['stage'] in ('binding', 'running', 'submit'):
            active[key] = pool.submit(execute, job)
        elif job['stage'] == 'review':
            stage = by_key.get(key, {}).get('agentProgress', {}).get('stage')
            if stage in ('QUEUED_FOR_FIX', 'QUEUED_FOR_COMMIT') or not CAN_REVIEW:
                if not CAN_REVIEW:
                    job['retryAt'] = time.time()+45
                    save(file,job)
                active['commit-'+job['jobId']] = pool.submit(approved_commit, job)
    if not can_take or not control.enabled('CODEX'):
        return
    if NODE == 'MAC' and 'review-transfer' not in active:
        active['review-transfer'] = pool.submit(sync_reviews, REPO, api, log_failure)
    if sum(1 for k in active if k.startswith('MOS-')) < 2:
        request = api('/ag-task-bridge/provisioning/next')
        if request:
            validate(request)
            key = request['ticketKey']
            file = job_file(request)
            request.pop('recentComments', None)
            if file.exists():
                prior = json.loads(file.read_text())
                if prior['requestId'] != request['requestId'] or prior['stage'] in ('running','submit','review','committed'):
                    raise RuntimeError('Conflicting job')
            if key in active:
                api('/ide-task-bridge/provisioning/' + request['jobId'] + '/defer',
                    dict(requestId=request['requestId'], failureCode='CODEX_TICKET_BUSY'))
            else:
                active[key] = pool.submit(execute, dict(request, stage='claim'))
    if 'analysis' not in active:
        for row in rows:
            if eligible(row) and row['key'] not in active:
                file = STATE / (review_id(row) + '.json')
                state = json.loads(file.read_text()) if file.exists() else {}
                if not state.get('analysis') and state.get('retryAt', 0) <= time.time():
                    active['analysis'] = pool.submit(review, row)
                    break


def sync():
    # When the central controller becomes available, the server owns desired state.
    try:
        state = api('/ide-task-bridge/mission-workers/sync', dict(machine=NODE, workers=control.status()))
    except HTTPError as error:
        if error.code == 404 and not control.read('central', False):
            return
        raise
    for row in state:
        engine, host = row['id'].split('_')
        if host == NODE:
            control.set_switch(engine, row['enabled'], 'mOS')
    control.put('central', True)


def main():
    STATE.mkdir(parents=True, exist_ok=True)
    TREES.mkdir(parents=True, exist_ok=True)
    lock = (STATE / 'service.lock').open('a')
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    pool = concurrent.futures.ThreadPoolExecutor(max_workers=4)
    active = {}
    count = 0
    while True:
        rows = []
        try:
            run(REPO, CODEX, 'login', 'status', timeout=8)
            ready = True
        except Exception as err:
            log_failure('Codex login', err)
            ready = False
        control.health('CODEX', ready)
        try:
            # Antigravity still needs its heartbeat and switch when Codex is signed out.
            sync()
            if ready and CAN_REVIEW and (control.enabled('CODEX') or any(STATE.glob('job-*.json'))):
                rows = api('/agent/bug-reports')
        except Exception as err:
            log_failure('Mission readiness', err)
            control.health('CODEX', False)
            ready = False
        try:
            schedule(pool, active, rows, ready)
            if ready and count % 40 == 0:
                print(NODE, 'Codex polling OK, enabled:', control.enabled('CODEX'), 'active:', len(active))
            count += 1
        except Exception as err:
            log_failure('Mission polling', err)
            control.health('CODEX', False)
        time.sleep(POLL)


if __name__ == '__main__':
    main()
