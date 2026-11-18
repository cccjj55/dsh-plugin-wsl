# dsh-plugin-wsl

**Run bash inside WSL from dsh.** One tool, `wsl_sh`, with exit code, timeout and an honest truncation notice.

dsh on Windows can only run Windows-native commands. Most robotics / ML work is Linux-shaped —
`pip`, `colcon`, `nvidia-smi`, `systemd`, `apt` — so the usual workaround is copying commands into
another terminal by hand. This plugin closes that loop: the agent calls `wsl_sh`, gets stdout/stderr
and a real exit code back, and keeps going.

```
$ uname -a && python3 -V
exit=0  duration=2631ms
--- stdout ---
Linux DESKTOP 6.6.87.2-microsoft-standard-WSL2 x86_64 GNU/Linux
Python 3.12.3
--- stderr ---
wsl: 检测到 localhost 代理配置，但未镜像到 WSL。NAT 模式下的 WSL 不支持 localhost 代理。
```

(The stderr line above is real: WSL warns about the proxy setup on every call. The plugin passes it
through instead of hiding it — that warning is why a `pip install` is slow, and hiding it would cost
you an hour of debugging.)

## Install

```bash
# 1) add the package to a profile (forwards to pnpm inside the profile dir)
dsh plugin --profile web add github:cccjj55/dsh-plugin-wsl

# 2) enable the bundle: add the package name to dsh.profile.bundles
#    in $DSH_HOME/profiles/web/package.json
```

```json
{
  "dsh": {
    "profile": {
      "bundles": ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "dsh-plugin-wsl"]
    }
  }
}
```

Restart the profile. No config required; optional keys are listed below.

## Tool

| parameter | type | required | meaning |
| --- | --- | --- | --- |
| `command` | string | yes | bash command to run |
| `description` | string | yes | 5–10 word description, shown in the UI |
| `workdir` | string | no | **Linux** path to `cd` into (Windows paths are not translated) |
| `timeoutMs` | number | no | kill after this long (default 120000) |
| `distribution` | string | no | e.g. `Ubuntu-24.04`; defaults to the WSL default distro |

Profile config (all optional):

```yaml
# cordis.patch.yml
plugins:
  wsl:
    distribution: Ubuntu-24.04
    timeoutMs: 300000
    maxOutput: 20000
```

## Design notes

- **UTF-8 only.** `wsl.exe` prints its own diagnostics as UTF-16 while Linux programs print UTF-8.
  The plugin sets `WSL_UTF8=1` before spawning so the two streams never mix into mojibake.
- **Truncation is reported, not silenced.** Output is capped (default 20 000 chars) and the result
  says so. A truncated test log that looks complete is worse than an obviously truncated one.
- **Timeout kills the process and returns what was produced**, with `timedOut` set, so the caller can
  decide whether a longer bound is worth it.
- **Fails loudly off Windows.** On Linux/macOS it throws a message pointing at the built-in `bash`
  tool instead of surfacing a confusing spawn error.

## Limitations

- Non-interactive only: there is no PTY, so `vim`, `sudo` password prompts and anything that reads
  from a terminal will hang until the timeout.
- Windows paths are not translated. Pass Linux paths (`/home/you/...`), or `/mnt/c/...` for Windows
  files.
- Each call is a fresh `wsl.exe` (~0.2–2.6 s overhead). For many small commands, batch them into one
  `bash -lc` invocation.

## Test

```bash
node test/smoke.mjs        # includes a real wsl.exe call (Windows)
node test/smoke.mjs --dry  # helper/contract checks only (any OS)
```

## Roadmap

- [ ] optional PTY mode for interactive tools
- [ ] path translation helper (Windows ↔ WSL)
- [ ] streaming output for long builds

## License

MIT
