/**
 * dsh-plugin-wsl — run bash inside WSL from dsh.
 *
 * Why this exists: dsh on Windows can only run Windows-native commands. Most
 * robotics / data work here is Linux-shaped (`pip`, `colcon`, `nvidia-smi`),
 * and the usual workaround is copying commands into another terminal by hand.
 * This plugin exposes one tool, `wsl_sh`, that runs a bash command inside the
 * default (or a named) WSL distribution and returns exit code + output.
 *
 * Design notes
 * ------------
 * * Output is decoded as UTF-8. `wsl.exe` itself prints UTF-16 for its own
 *   messages, but output from Linux programs is UTF-8; we set `WSL_UTF8=1` so
 *   the two never mix into mojibake.
 * * Output is capped (default 20000 chars). Truncation is reported in the
 *   result instead of silently shortening, because a truncated test log that
 *   looks complete is worse than an obvious one.
 * * A timeout kills the local WSL client and returns what was produced so far,
 *   plus a flag, so the caller can decide whether to retry with a longer bound.
 * * Non-Windows hosts get a clear error rather than a confusing spawn failure.
 */

/** Cordis plugin name. */
export const name = 'wsl'

/** Required services: we only need the tool registry. */
export const inject = ['tools']

const DEFAULT_TIMEOUT_MS = 120_000
const DEFAULT_MAX_OUTPUT = 20_000

/** dsh passes the profile config verbatim; keep defaults here so Config is optional. */
function resolveConfig(config) {
  const cfg = config ?? {}
  return {
    distribution: typeof cfg.distribution === 'string' ? cfg.distribution : '',
    timeoutMs: Number.isFinite(cfg.timeoutMs) && cfg.timeoutMs > 0 ? Number(cfg.timeoutMs) : DEFAULT_TIMEOUT_MS,
    maxOutput: Number.isFinite(cfg.maxOutput) && cfg.maxOutput > 0 ? Number(cfg.maxOutput) : DEFAULT_MAX_OUTPUT,
    allowNonWindows: cfg.allowNonWindows === true,
  }
}

/**
 * Quote a path for `bash -lc`. Single quotes survive everything except `'`
 * itself, which is escaped as the standard `'\''` sequence.
 */
export function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`
}

/**
 * Build the argv passed to wsl.exe.
 * @param command - bash command to run.
 * @param options - distribution and working directory.
 */
export function buildArgv(command, { distribution = '', workdir = '' } = {}) {
  // `-d <distro>` only when asked for; otherwise the user's default applies.
  const argv = distribution ? ['-d', distribution] : []
  const script = workdir ? `cd ${shellQuote(workdir)} && ${command}` : command
  return [...argv, '--', 'bash', '-lc', script]
}

/** Drain every chunk, retain a bounded prefix, and count Unicode code points. */
export function captureOutput(stream, limit) {
  let head = ''
  let count = 0
  // Node's stream decoder preserves UTF-8 sequences split across data events.
  stream.setEncoding('utf8')
  stream.on('data', (chunk) => {
    for (const char of chunk) {
      if (count < limit) head += char
      count++
    }
  })
  return () => ({
    text: count > limit ? `${head}\n… [truncated ${count - limit} chars]` : head,
    truncated: count > limit,
  })
}

/**
 * Spawn `wsl.exe` and collect stdout/stderr.
 *
 * Exported so it can be unit-tested without booting dsh.
 */
export async function runInWsl(command, options = {}) {
  const { spawn } = await import('node:child_process')

  if (process.platform !== 'win32' && !options.allowNonWindows) {
    throw new Error(
      'wsl_sh requires Windows (it calls wsl.exe). On Linux/macOS use the built-in bash tool.',
    )
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const maxOutput = options.maxOutput ?? DEFAULT_MAX_OUTPUT
  if (!Number.isSafeInteger(maxOutput) || maxOutput < 1) {
    throw new RangeError('maxOutput must be a positive integer')
  }
  const argv = buildArgv(command, options)

  return new Promise((resolve) => {
    const started = Date.now()
    let settled = false
    let timedOut = false

    const child = spawn('wsl.exe', argv, {
      env: { ...process.env, WSL_UTF8: '1' },
      windowsHide: true,
    })

    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGKILL')
    }, timeoutMs)

    const readOut = captureOutput(child.stdout, maxOutput)
    const readErr = captureOutput(child.stderr, maxOutput)

    child.on('error', (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({
        ok: false,
        exitCode: null,
        timedOut,
        durationMs: Date.now() - started,
        stdout: '',
        stderr: String(error?.message ?? error),
      })
    })

    child.on('close', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      const out = readOut()
      const err = readErr()
      resolve({
        ok: code === 0 && !timedOut,
        exitCode: code,
        timedOut,
        truncated: out.truncated || err.truncated,
        durationMs: Date.now() - started,
        stdout: out.text,
        stderr: err.text,
      })
    })
  })
}

/** Render a result as the model-facing text block. */
export function formatResult(result, command) {
  const lines = [
    `$ ${command}`,
    `exit=${result.exitCode ?? 'null'}  duration=${result.durationMs}ms${result.timedOut ? '  (timed out)' : ''}`,
  ]
  if (result.stdout.trim()) lines.push('--- stdout ---', result.stdout.trimEnd())
  if (result.stderr.trim()) lines.push('--- stderr ---', result.stderr.trimEnd())
  if (!result.stdout.trim() && !result.stderr.trim()) lines.push('(no output)')
  if (result.truncated) lines.push('note: output was truncated; narrow the command to see the rest')
  return lines.join('\n')
}

/**
 * Cordis entry point.
 * @param ctx - mounting context; must expose `tools`.
 * @param config - optional { distribution, timeoutMs, maxOutput, allowNonWindows }.
 */
export function apply(ctx, config) {
  const cfg = resolveConfig(config)

  ctx.tools.register({
    name: 'wsl_sh',
    description:
      'Run a bash command inside WSL (wsl.exe) and return exit code, stdout and stderr. ' +
      'Use for Linux-only tooling on a Windows host (pip, apt, colcon, nvidia-smi). ' +
      'Output is capped and truncation is reported. The command must be non-interactive.',
    parameters: {
      command: {
        type: 'string',
        required: true,
        description: 'Bash command to run inside WSL.',
      },
      description: {
        type: 'string',
        required: true,
        description:
          'Clear, concise description of what this command does in active voice, 5-10 words (shown in the UI).',
      },
      workdir: {
        type: 'string',
        description:
          'Linux path to cd into before running (e.g. /home/me/project). Windows paths are not translated.',
      },
      timeoutMs: {
        type: 'number',
        description: `Kill the command after this many milliseconds (default ${cfg.timeoutMs}).`,
      },
      distribution: {
        type: 'string',
        description: 'WSL distribution name, e.g. Ubuntu-24.04. Defaults to the WSL default distribution.',
      },
    },
    async execute(args) {
      const result = await runInWsl(args.command, {
        distribution: args.distribution ?? cfg.distribution,
        workdir: args.workdir ?? '',
        timeoutMs: args.timeoutMs ?? cfg.timeoutMs,
        maxOutput: cfg.maxOutput,
        allowNonWindows: cfg.allowNonWindows,
      })
      return formatResult(result, args.command)
    },
  })
}
