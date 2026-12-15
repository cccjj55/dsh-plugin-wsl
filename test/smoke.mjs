/**
 * Smoke test: proves the tool contract without booting dsh.
 *
 *   node test/smoke.mjs            # real WSL call (Windows only)
 *   node test/smoke.mjs --dry      # skip the spawn, only check pure helpers
 */
import { PassThrough } from 'node:stream'
import { finished } from 'node:stream/promises'
import { apply, buildArgv, captureOutput, formatResult, runInWsl, shellQuote } from '../lib/index.js'

const dry = process.argv.includes('--dry')
let failures = 0

function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (!ok) {
    failures += 1
    console.error(`FAIL ${label}\n  expected ${JSON.stringify(expected)}\n  actual   ${JSON.stringify(actual)}`)
  } else {
    console.log(`ok   ${label}`)
  }
}

// --- pure helpers -----------------------------------------------------------
check('shellQuote plain', shellQuote('/home/me/project'), "'/home/me/project'")
check('shellQuote with space', shellQuote('/home/me/my project'), "'/home/me/my project'")
check("shellQuote with quote", shellQuote("a'b"), "'a'\\''b'")
check('argv default', buildArgv('uname -a'), ['--', 'bash', '-lc', 'uname -a'])
check('argv with distro', buildArgv('uname', { distribution: 'Ubuntu-24.04' }),
  ['-d', 'Ubuntu-24.04', '--', 'bash', '-lc', 'uname'])
check('argv with workdir', buildArgv('ls', { workdir: '/home/me' }),
  ['--', 'bash', '-lc', "cd '/home/me' && ls"])

// --- registry contract ------------------------------------------------------
let registered = null
apply({ tools: { register: (def) => { registered = def } } }, {})
check('registers one tool', registered?.name, 'wsl_sh')
check('command is required', registered?.parameters?.command?.required, true)
check('description is required', registered?.parameters?.description?.required, true)

// --- formatting -------------------------------------------------------------
const fake = { ok: true, exitCode: 0, timedOut: false, durationMs: 12, stdout: 'liunx\n', stderr: '' }
const rendered = formatResult(fake, 'uname')
check('format includes exit code', rendered.split('\n')[1].startsWith('exit=0'), true)
check('format includes stdout', rendered.includes('liunx'), true)
const log = new PassThrough()
const collect = captureOutput(log, 3)
const bytes = Buffer.from('仿真🛠' + 'x'.repeat(10000))
log.write(bytes.subarray(0, 2))
log.write(bytes.subarray(2, 50))
log.end(bytes.subarray(50))
await finished(log)
check('UTF-8 split, full skipped count', collect(), {
  text: '仿真🛠\n… [truncated 10000 chars]', truncated: true,
})
const failed = formatResult({ ...fake, ok: false, exitCode: 42, stderr: 'replay failed', truncated: true }, 'replay')
check('failure and truncation visible together', failed.includes('exit=42') &&
  failed.includes('replay failed') && failed.includes('output was truncated'), true)

// --- real spawn (opt-in) ----------------------------------------------------
if (!dry) {
  const result = await runInWsl('echo "hello from $(uname -s)"; python3 -V', { timeoutMs: 60_000 })
  console.log('\n--- real wsl_sh ---')
  console.log(formatResult(result, 'echo …; python3 -V'))
  check('real call exit code', result.exitCode, 0)
  check('real call mentions Linux', result.stdout.includes('hello from Linux'), true)
  const error = await runInWsl("printf '%04096d' 0; echo 'fixture_failed' >&2; exit 42", { maxOutput: 256 })
  check('nonzero exit is preserved', [error.exitCode, error.ok, error.timedOut], [42, false, false])
  check('long stdout accurately shortened', error.stdout.endsWith('[truncated 3840 chars]'), true)
  check('stderr preserved separately', error.stderr.includes('fixture_failed'), true)
}

console.log(failures ? `\n${failures} failure(s)` : '\nall checks passed')
process.exit(failures ? 1 : 0)
