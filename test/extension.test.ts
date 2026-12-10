import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { AnimationOptions } from '../src/overlay-controller';
import * as originalOverlay from '../src/overlay-controller';
import type { LoveBombApi } from '../src/extension';

function eventSource() {
  const listeners = new Set<(value: unknown) => unknown>();
  return {
    register(listener: (value: unknown) => unknown) { listeners.add(listener); return { dispose() { listeners.delete(listener); } }; },
    fire(value: unknown) { for (const listener of listeners) listener(value); }
  };
}

function fixture() {
  const manifest = require('../../package.json') as { contributes: { configuration: { properties: Record<string, { default: unknown }> } } };
  const config = new Map(Object.entries(manifest.contributes.configuration.properties).map(([key, value]) => [key, value.default]));
  const changes = eventSource(), focus = eventSource(), terminal = eventSource(), tasks = eventSource();
  const commands = new Map<string, (...args: unknown[]) => unknown>();
  const calls: string[] = [];
  const items: { text: string; color: string; disposed: boolean; alignment: number; priority: number }[] = [];
  const subscriptions: { dispose(): void }[] = [];
  let controller!: FakeController;
  let uriHandler!: { handleUri(uri: { path: string; query: string }): void };
  class FakeController extends EventEmitter {
    state = 'idle';
    starts: AnimationOptions[] = [];
    warms = 0;
    constructor() { super(); controller = this; }
    async warmup() { this.warms++; }
    async start(options: AnimationOptions) { this.starts.push(options); this.state = 'running'; this.emit('state', this.state); }
    stop() { this.state = 'idle'; this.emit('state', this.state); }
    dispose() { this.removeAllListeners(); }
  }
  const mock = {
    StatusBarAlignment: { Left: 1, Right: 2 },
    TerminalShellExecutionCommandLineConfidence: { Low: 0, Medium: 1, High: 2 },
    ConfigurationTarget: { Global: 1 },
    MarkdownString: class {
      isTrusted: unknown;
      constructor(public value: string) {}
      appendMarkdown(value: string) { this.value += value; return this; }
    },
    workspace: {
      onDidChangeConfiguration: changes.register,
      getConfiguration(section: string) {
        return {
          get(key: string, fallback?: unknown) { return config.has(`${section}.${key}`) ? config.get(`${section}.${key}`) : fallback; },
          async update(key: string, value: unknown) {
            config.set(`${section}.${key}`, value);
            changes.fire({ affectsConfiguration: (name: string) => `${section}.${key}`.startsWith(name) });
          }
        };
      }
    },
    commands: {
      registerCommand(name: string, callback: (...args: unknown[]) => unknown) {
        commands.set(name, callback); return { dispose() { commands.delete(name); } };
      },
      async executeCommand(name: string, ...args: unknown[]) {
        calls.push(name);
        if (name === 'example.fail') throw new Error('Failed');
        return commands.has(name) ? commands.get(name)!(...args) : 'ok';
      }
    },
    window: {
      state: { focused: true },
      onDidChangeWindowState: focus.register,
      onDidEndTerminalShellExecution: terminal.register,
      registerUriHandler(handler: typeof uriHandler) { uriHandler = handler; return { dispose() {} }; },
      createOutputChannel() { return { appendLine() {}, show() {}, dispose() {} }; },
      createStatusBarItem(_id: string, alignment: number, priority: number) {
        const item = { text: '', color: '', disposed: false, alignment, priority, show() {}, hide() {}, dispose() { this.disposed = true; } };
        items.push(item); return item;
      },
      async showErrorMessage() {}, async showInformationMessage() {}
    },
    tasks: { onDidEndTaskProcess: tasks.register }
  };
  const loader = require('node:module') as { _load: (name: string, parent: unknown, isMain: boolean) => unknown };
  const originalLoad = loader._load;
  loader._load = function(name, parent, isMain) {
    if (name === 'vscode') return mock;
    if (name === './overlay-controller') return { ...originalOverlay, OverlayController: FakeController };
    return originalLoad.call(this, name, parent, isMain);
  };
  let api: LoveBombApi;
  try {
    for (const name of ['../src/extension', '../src/button']) delete require.cache[require.resolve(name)];
    const extension = require('../src/extension') as { activate(context: { extensionPath: string; subscriptions: typeof subscriptions }): LoveBombApi };
    api = extension.activate({ extensionPath: 'C:\\love bomb', subscriptions });
  } finally { loader._load = originalLoad; }
  return {
    api, controller, config, changes, focus, terminal, tasks, commands, calls, items, mock,
    uri: (path: string, query: string) => uriHandler.handleUri({ path, query }),
    dispose: () => subscriptions.forEach(item => item.dispose())
  };
}

test('button settings apply live and the API accepts one-off effect overrides', async t => {
  const f = fixture(); t.after(f.dispose);
  assert.equal(f.controller.warms, 1);
  f.config.set('loveBomb.button.label', 'Yay!'); f.config.set('loveBomb.button.alignment', 'left');
  f.changes.fire({ affectsConfiguration: () => true });
  assert.equal(f.items.at(-1)?.text, '$(heart-filled) Yay!');
  assert.equal(f.items.at(-1)?.alignment, 1);
  assert.equal(f.items[0].disposed, true);
  await f.api.burst({ duration: 5, maxHearts: 90 });
  assert.deepEqual(f.controller.starts[0], { duration: 5, maxHearts: 90, intensity: 'lovely', motion: 'auto' });
  f.api.stop(); assert.equal(f.controller.state, 'idle');
});

test('terminal and task events trigger only confirmed configured successes', t => {
  const f = fixture(); t.after(f.dispose);
  const push = (exitCode: number | undefined) => f.terminal.fire({ exitCode, execution: { commandLine: { value: 'git push origin main', confidence: 2 } } });
  push(1); push(undefined); assert.equal(f.controller.starts.length, 0);
  push(0); assert.equal(f.controller.starts.length, 1);
  f.config.set('loveBomb.triggers.tasks', ['build']);
  f.tasks.fire({ exitCode: 1, execution: { task: { name: 'build' } } });
  f.tasks.fire({ exitCode: 0, execution: { task: { name: 'test' } } });
  assert.equal(f.controller.starts.length, 1);
  f.tasks.fire({ exitCode: 0, execution: { task: { name: 'build' } } });
  assert.equal(f.controller.starts.length, 2);
  f.config.set('loveBomb.triggers.enabled', false); push(0);
  assert.equal(f.controller.starts.length, 2);
  assert.ok(f.calls.every(name => name === 'setContext'), 'watchers never execute a Git or terminal command');
});

test('background celebrations wait for focus and Stop cancels a queued effect', async t => {
  const f = fixture(); t.after(f.dispose);
  f.mock.window.state.focused = false;
  await f.api.burst({ duration: 4 }); assert.equal(f.controller.starts.length, 0);
  f.mock.window.state.focused = true; f.focus.fire({ focused: true });
  assert.equal(f.controller.starts.length, 1);
  assert.equal(f.controller.starts[0].duration, 4);
  f.mock.window.state.focused = false; await f.api.burst({}); f.api.stop();
  f.mock.window.state.focused = true; f.focus.fire({ focused: true });
  assert.equal(f.controller.starts.length, 1);
});

test('command wrapper awaits completion and does not celebrate rejection', async t => {
  const f = fixture(); t.after(f.dispose);
  const run = f.commands.get('loveBomb.run')!;
  assert.equal(await run({ command: 'example.success', args: ['value'], effect: { duration: 3 } }), 'ok');
  assert.equal(f.controller.starts.length, 1);
  await assert.rejects(async () => run({ command: 'example.fail' }), /Failed/);
  assert.equal(f.controller.starts.length, 1);
});

test('URI activation shares the same reusable burst and stop functions', t => {
  const f = fixture(); t.after(f.dispose);
  f.uri('/burst', 'duration=6&intensity=subtle&maxHearts=70');
  assert.deepEqual(f.controller.starts[0], { duration: 6, intensity: 'subtle', motion: 'auto', maxHearts: 70 });
  f.uri('/stop', ''); assert.equal(f.controller.state, 'idle');
  f.uri('/unknown', 'duration=4'); assert.equal(f.controller.starts.length, 1);
});
