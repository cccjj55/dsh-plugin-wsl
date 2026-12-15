# dsh-plugin-wsl · 在 Windows 上定位 Linux 回放任务的失败

从 Windows 调用 WSL 做仿真回放时，几千行进度日志很容易淹没最后的报错。我把标准输出、标准错误和退出码分开返回，让调用方即使只看到前几行，也能区分任务失败、超时和日志截断。

[查看 WSL 调用](lib/index.js) · [重放失败案例](test/demo-report.mjs) · [查看自动测试](test/smoke.mjs)

![一次真实 WSL 命令产生 4096 个模拟日志字符，保留 256 个，省略 3840 个。标准错误保留失败标记，退出码为 42。](docs/replay.svg)

**实跑案例**　用 Bash 生成 128 行模拟帧日志，向标准错误写入失败标记并主动返回 42。插件在两个输出流上分别限制长度。本次标准输出收到 4,096 个字符，保留 256 个，准确报告省略的 3,840 个，调用方仍读到了失败标记。

**我的改动**　用流式 UTF-8 解码处理跨块中文和表情字符，按 Unicode 码点计算截断长度。达到限制后继续计数，内存只保留前缀。测试覆盖非零退出、跨块文本和超长日志。演示图只写入经过断言的固定字段，不包含本机原始日志。

```bash
node test/demo-report.mjs   # Windows + WSL，重建 docs/replay.svg
node test/smoke.mjs         # 同时覆盖成功和失败的 WSL 命令
node test/smoke.mjs --dry   # 其他系统可单独检查解码、截断与格式化
```

## Bash commands from dsh on Windows

The `wsl_sh` tool invokes Bash in a selected WSL distribution and returns the exit status, timeout flag and bounded output from each stream.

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
- **Timeout stops the local WSL client** and sets `timedOut`. Descendant processes inside Linux may still be running.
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
