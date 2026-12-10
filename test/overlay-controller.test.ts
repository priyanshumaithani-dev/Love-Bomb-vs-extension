import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { PassThrough } from 'node:stream';
import { OverlayController, normalizeOptions, readAnimationOptions } from '../src/overlay-controller';

class FakeHelper extends EventEmitter {
  stdin = new PassThrough();
  stdout = new PassThrough();
  stderr = new PassThrough();
  exitCode: number | null = null;
  writes = '';
  constructor() {
    super();
    this.stdin.on('data', (chunk: Buffer) => { this.writes += chunk; });
  }
  kill(): boolean { this.exitCode = 1; this.emit('close', 1); return true; }
}

function fixture(startupTimeout = 500) {
  const children: { child: FakeHelper; file: string; args: string[]; options: { windowsHide: boolean; stdio: ['pipe', 'pipe', 'pipe']; shell?: boolean } }[] = [];
  const controller = new OverlayController({
    extensionPath: 'C:\\extensions\\love bomb', editorPath: 'C:\\VS Code\\Code.exe', startupTimeout,
    spawnProcess: (file, args, options) => {
      const child = new FakeHelper();
      children.push({ child, file, args, options });
      return child;
    }
  });
  return { controller, children };
}

test('settings are bounded and cannot inject bridge commands', () => {
  assert.deepEqual(normalizeOptions({ duration: Infinity, intensity: '__proto__', motion: 'full\nexit' }),
    { duration: 12, count: 160, motion: 'auto' });
  assert.equal(normalizeOptions({ duration: 1000 }).duration, 60);
  assert.equal(normalizeOptions({ duration: -3 }).duration, 3);
  assert.equal(normalizeOptions({ intensity: 'overload', maxHearts: 72.9 }).count, 72);
  assert.equal(normalizeOptions({ maxHearts: -5 }).count, 24);
  assert.deepEqual(readAnimationOptions(null), {});
  assert.deepEqual(readAnimationOptions('exit\n'), {});
});

test('prewarming does not animate and the first click reuses the prepared helper', async () => {
  const { controller, children } = fixture();
  const warming = controller.warmup();
  const child = children[0].child;
  child.stdout.write('ready\n'); await warming;
  assert.equal(controller.state, 'idle');
  assert.equal(child.writes, '');
  await controller.start({});
  assert.equal(children.length, 1);
  assert.match(child.writes, /^burst\t/);
  controller.dispose(); child.kill();
});

test('waits for readiness and reuses one hidden helper with shell-free path arguments', async () => {
  const { controller, children } = fixture();
  const starting = controller.start({ duration: 8, intensity: 'subtle', motion: 'full' });
  const { child, options, args } = children[0];
  assert.equal(controller.state, 'starting');
  assert.equal(child.writes, '');
  assert.equal(options.windowsHide, true);
  assert.equal(options.shell, undefined);
  assert.ok(args.includes('C:\\VS Code\\Code.exe'));
  child.stdout.write('rea'); child.stdout.write('dy\n');
  await starting;
  assert.match(child.writes, /burst\t1\t8\t90\tfull\n/);
  await controller.start({});
  assert.equal(children.length, 1);
  assert.equal(controller.state, 'running');
  child.stdout.write('finished\t1\n');
  assert.equal(controller.state, 'running', 'stale events must not stop a newer burst');
  child.stdout.write('finished\t2\n');
  assert.equal(controller.state, 'idle');
  controller.dispose(); child.kill();
});

test('stop cancels a click during cold startup', async () => {
  const { controller, children } = fixture();
  const starting = controller.start({});
  controller.stop();
  children[0].child.stdout.write('ready\n');
  await starting;
  assert.equal(children[0].child.writes, '');
  assert.equal(controller.state, 'idle');
  controller.dispose(); children[0].child.kill();
});

test('a stopped burst finishing cannot reset a new burst', async () => {
  const { controller, children } = fixture();
  const starting = controller.start({});
  const child = children[0].child;
  child.stdout.write('ready\n'); await starting;
  controller.stop(); await controller.start({});
  child.stdout.write('finished\t1\n');
  assert.equal(controller.state, 'running');
  child.stdout.write('error\t1\told failure\n');
  assert.equal(controller.state, 'running');
  controller.dispose(); child.kill();
});

test('native errors clear the running state and report a useful message', async () => {
  const { controller, children } = fixture();
  const starting = controller.start({});
  children[0].child.stdout.write('ready\n'); await starting;
  const failure = once(controller, 'failure');
  children[0].child.stdout.write('error\t1\tFocus your VS Code window.\n');
  assert.match((await failure)[0].message, /Focus your VS Code/);
  assert.equal(controller.state, 'idle');
  controller.dispose(); children[0].child.kill();
});

test('unexpected helper exit resets the bridge so the next click can recover', async () => {
  const { controller, children } = fixture();
  const starting = controller.start({});
  children[0].child.stdout.write('ready\n'); await starting;
  const failure = once(controller, 'failure');
  children[0].child.kill(); await failure;
  assert.equal(controller.state, 'idle');
  const retry = controller.start({});
  assert.equal(children.length, 2);
  children[1].child.stdout.write('ready\n'); await retry;
  controller.dispose(); children[1].child.kill();
});

test('startup timeout cleans up the helper and permits retry', async () => {
  const { controller, children } = fixture(25);
  const failure = once(controller, 'failure');
  await controller.start({});
  assert.match((await failure)[0].message, /too long/);
  assert.equal(children[0].child.exitCode, 1);
  assert.equal(controller.state, 'idle');
  controller.dispose();
});

test('dispose during startup never sends a late animation command', async () => {
  const { controller, children } = fixture();
  const starting = controller.start({});
  controller.dispose();
  children[0].child.stdout.write('ready\n'); await starting;
  assert.doesNotMatch(children[0].child.writes, /burst/);
  assert.match(children[0].child.writes, /exit\n/);
  children[0].child.kill();
});
