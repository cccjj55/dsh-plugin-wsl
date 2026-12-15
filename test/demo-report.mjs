/** Run the real WSL client against a synthetic replay log. Publish only fixed fields. */
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { runInWsl } from '../lib/index.js'

const command = [
  "for i in {1..128}; do printf 'frame %03d  ....................\\n' \"$i\"; done",
  'echo replay_fixture_failed >&2',
  'exit 42',
].join('; ')
const maxOutput = 256
const result = await runInWsl(command, { maxOutput, timeoutMs: 60000 })
const skipped = Number(/truncated (\d+) chars/.exec(result.stdout)?.[1])
const failureMarker = result.stderr.includes('replay_fixture_failed')
assert.equal(result.exitCode, 42)
assert.equal(result.ok, false)
assert.equal(result.timedOut, false)
assert.equal(result.truncated, true)
assert.equal(failureMarker, true)
assert.equal(skipped, 3840)

const keptWidth = 960 * maxOutput / (maxOutput + skipped)
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1060" height="365" viewBox="0 0 1060 365">
<rect width="1060" height="365" rx="12" fill="#0E1A2A"/>
<g font-family="Arial, sans-serif" fill="#E8F2FB">
  <text x="50" y="54" font-size="28" font-weight="bold">Replay log   /   128 simulated frames</text>
  <text x="1010" y="52" fill="#FF987D" text-anchor="end" font-size="22" font-weight="bold">EXIT ${result.exitCode}</text>
  <text x="50" y="104" font-size="18" fill="#B5CDE2">STDOUT    /    ${maxOutput + skipped} characters received</text>
  <rect x="50" y="125" width="960" height="39" fill="#304862"/>
  <rect x="50" y="125" width="${keptWidth}" height="39" fill="#56DFC0"/>
  <text x="50" y="198" font-size="20" fill="#56DFC0">${maxOutput} kept</text>
  <text x="1010" y="198" text-anchor="end" font-size="20" fill="#C0D4EB">${skipped} omitted and counted</text>
  <path d="M50 228H1010" stroke="#354960"/>
  <text x="50" y="277" font-size="17" fill="#B5CDE2">STDERR</text>
  <text x="230" y="277" font-size="22" font-family="monospace" fill="#FFB79A">replay_fixture_failed</text>
  <text x="50" y="326" font-size="17" fill="#B5CDE2">RESULT</text>
  <text x="230" y="326" font-size="21">Failed command   /   Output truncated   /   No timeout</text>
</g></svg>\n`
const dir = new URL('../docs/', import.meta.url)
await mkdir(dir, { recursive: true })
await writeFile(new URL('replay.svg', dir), svg)
console.log({ exit: result.exitCode, maxOutput, skipped, failureMarker })
