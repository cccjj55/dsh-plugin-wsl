/**
 * Smoke test: proves the tool contract without booting dsh.
 *
 *   node test/smoke.mjs            # real WSL call (Windows only)
 *   node test/smoke.mjs --dry      # skip the spawn, only check pure helpers
 */
import { apply, buildArgv, formatResult, runInWsl, shellQuote } from '../lib/index.js'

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

// --- real spawn (opt-in) ----------------------------------------------------
if (!dry) {
  const result = await runInWsl('echo "hello from $(uname -s)"; python3 -V', { timeoutMs: 60_000 })
  console.log('\n--- real wsl_sh ---')
  console.log(formatResult(result, 'echo …; python3 -V'))
  check('real call exit code', result.exitCode, 0)
  check('real call mentions Linux', result.stdout.includes('hello from Linux'), true)
}

console.log(failures ? `\n${failures} failure(s)` : '\nall checks passed')
process.exit(failures ? 1 : 0)
