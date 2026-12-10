const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const readline = require('node:readline');

const helper = spawn(path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'), [
  '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-STA',
  '-File', path.join(__dirname, '../native/Start-Hearts.ps1'),
  '-EditorPath', process.execPath, '-ParentId', String(process.pid)
], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
let ready = false;
let rejected = false;
const timeout = setTimeout(() => { helper.kill(); throw new Error('Native helper timed out'); }, 20000);
helper.stderr.on('data', (chunk) => process.stderr.write(chunk));
readline.createInterface({ input: helper.stdout }).on('line', (line) => {
  console.log(line);
  if (line === 'ready') { ready = true; helper.stdin.write('burst\t1\t999\t230\tfull\n'); }
  else if (line.startsWith('error\t1\tInvalid animation settings.')) { rejected = true; helper.stdin.end('exit\n'); }
  else if (line.startsWith('error\t')) { helper.stdin.end('exit\n'); process.exitCode = 1; }
});
helper.on('close', (code) => {
  clearTimeout(timeout);
  assert.equal(code, 0, 'helper should exit cleanly');
  assert.ok(ready, 'WPF helper should compile and start');
  assert.ok(rejected, 'helper should reject invalid input without opening an overlay');
  console.log('Native compilation, readiness, validation, and shutdown passed.');
});
