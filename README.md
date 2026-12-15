# DSH WSL

Run non-interactive Bash commands inside a WSL distribution from DeepSeek Harness on Windows. The `wsl_sh` tool returns the exit code, timeout status and separate previews of stdout and stderr.

## Replay example

A Bash script writes 128 synthetic progress lines, sends a failure marker to stderr and exits with code **42**. With a 256-character limit, the tool reports all **3,840 omitted characters** and preserves the error message and exit code.

![A simulated replay in WSL produces 4,096 characters of stdout. The preview retains 256 characters and reports a failure on stderr.](docs/replay.svg)

[WSL runner](lib/index.js) · [Replay script](test/demo-report.mjs) · [Tests](test/smoke.mjs)

```bash
node test/demo-report.mjs
```

Run the example on Windows with Node.js and a working WSL distribution. It checks the result before writing the figure to `docs/replay.svg`.

## Tool arguments

| Parameter | Type | Description |
| --- | --- | --- |
| `command` | string, required | Bash command to run |
| `description` | string, required | Short description shown in the UI |
| `workdir` | string | Linux working directory |
| `timeoutMs` | number | Time limit in milliseconds, default 120,000 |
| `distribution` | string | WSL distribution, for example `Ubuntu-24.04`. Defaults to the user's WSL selection. |

## DSH integration

The [package manifest](package.json) targets `@deepseek-ai/dsh-tools` version `0.2.0-rc.2`. The replay script runs the WSL client directly. It does not require a DSH profile or verify compatibility with other SDK versions.

For a profile using the declared SDK, the source package can be added from GitHub.

```bash
dsh plugin --profile web add github:cccjj55/dsh-plugin-wsl
```

The plugin accepts the following optional settings in the profile configuration.

```yaml
plugins:
  wsl:
    distribution: Ubuntu-24.04
    timeoutMs: 300000
    maxOutput: 20000
```

## Output handling

- Set `WSL_UTF8=1` before spawning `wsl.exe` so that WSL diagnostics and Linux output use the same encoding.
- Decode UTF-8 across chunk boundaries and count Unicode code points. Each stream keeps up to 20,000 characters by default and counts the rest without retaining the full log.
- A timeout stops the Windows client and sets `timedOut`. Linux descendants may continue running.
- On Linux or macOS, use the built-in Bash tool.

## Runtime limits

Each invocation starts a fresh `wsl.exe` process. Group short commands into one invocation to amortize the observed 0.2–2.6 s startup cost. Pass Linux paths such as `/home/user/project` or `/mnt/c/project` directly. The runner provides no interactive terminal, so commands that prompt for input can stall.

## Tests

```bash
node test/smoke.mjs        # Windows with WSL
node test/smoke.mjs --dry  # Portable helper and contract checks
```

[MIT license](LICENSE)
