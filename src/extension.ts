import * as vscode from 'vscode';
import { HeartButton, customizeButton } from './button';
import { OverlayController, readAnimationOptions, type AnimationOptions, type OverlayState } from './overlay-controller';
import { terminalEffect, matchesTask } from './trigger-matcher';

/** Other extensions can call activate() and reuse this API. */
export interface LoveBombApi {
  burst(options?: AnimationOptions): Promise<void>;
  stop(): void;
}

export function activate(context: vscode.ExtensionContext): LoveBombApi {
  const output = vscode.window.createOutputChannel('Love Bomb');
  const overlay = new OverlayController({
    extensionPath: context.extensionPath,
    editorPath: process.execPath,
    log: (message) => output.appendLine(message)
  });
  const button = new HeartButton();
  let pending: { options: AnimationOptions; expires: number } | undefined;

  overlay.on('state', (state: OverlayState) => {
    button.setState(state);
    void vscode.commands.executeCommand('setContext', 'loveBomb.running', state !== 'idle');
  });
  overlay.on('failure', (error: Error) => {
    output.appendLine(error.stack || error.message);
    void vscode.window.showErrorMessage(`Love Bomb: ${error.message}`, 'Show details').then((choice) => {
      if (choice) output.show(true);
    });
  });

  async function burst(value: unknown = {}): Promise<void> {
    if (process.platform !== 'win32') {
      await vscode.window.showInformationMessage('Love Bomb’s whole-window hearts currently need VS Code desktop on Windows.');
      return;
    }
    const overrides = Object.fromEntries(Object.entries(readAnimationOptions(value)).filter(([, option]) => option !== undefined));
    if (!vscode.window.state.focused) {
      // Terminal/task completions must never decorate another foreground app.
      pending = { options: overrides, expires: Date.now() + 30000 };
      return;
    }
    const settings = vscode.workspace.getConfiguration('loveBomb');
    await overlay.start({
      duration: settings.get('duration', 12),
      intensity: settings.get('intensity', 'lovely'),
      motion: settings.get('motion', 'auto'),
      maxHearts: settings.get('performance.maxHearts', 160),
      ...overrides
    });
  }

  function stop(): void { pending = undefined; overlay.stop(); }
  function automatic(options: AnimationOptions): void {
    if (process.platform === 'win32' && vscode.workspace.getConfiguration('loveBomb').get('triggers.enabled', true)) void burst(options);
  }
  function warmup(): void {
    if (process.platform === 'win32' && vscode.workspace.getConfiguration('loveBomb').get('performance.prewarm', true)) void overlay.warmup();
  }

  context.subscriptions.push(
    overlay, button, output,
    vscode.commands.registerCommand('loveBomb.burst', burst),
    vscode.commands.registerCommand('loveBomb.toggle', () => overlay.state === 'idle' ? burst() : stop()),
    vscode.commands.registerCommand('loveBomb.stop', stop),
    vscode.commands.registerCommand('loveBomb.customize', customizeButton),
    vscode.commands.registerCommand('loveBomb.settings', () => vscode.commands.executeCommand('workbench.action.openSettings', 'loveBomb')),
    vscode.commands.registerCommand('loveBomb.run', async (value: unknown) => {
      if (!value || typeof value !== 'object') return;
      const request = value as { command?: unknown; args?: unknown; effect?: unknown };
      if (typeof request.command !== 'string' || request.command === 'loveBomb.run') return;
      const result = await vscode.commands.executeCommand(request.command, ...(Array.isArray(request.args) ? request.args : []));
      await burst(request.effect);
      return result;
    }),
    vscode.window.onDidChangeWindowState(state => {
      if (!state.focused || !pending) return;
      const queued = pending; pending = undefined;
      if (Date.now() < queued.expires) void burst(queued.options);
    }),
    vscode.window.onDidEndTerminalShellExecution(event => {
      if (event.execution.commandLine.confidence === vscode.TerminalShellExecutionCommandLineConfidence.Low) return;
      const effect = terminalEffect(event.execution.commandLine.value, event.exitCode,
        vscode.workspace.getConfiguration('loveBomb').get('triggers.terminalCommands'));
      if (effect) automatic(effect);
    }),
    vscode.tasks.onDidEndTaskProcess(event => {
      if (matchesTask(event.execution.task.name, event.exitCode, vscode.workspace.getConfiguration('loveBomb').get('triggers.tasks'))) automatic({});
    }),
    vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration('loveBomb.performance.prewarm')) warmup();
      if (event.affectsConfiguration('loveBomb.triggers.enabled')) pending = undefined;
    }),
    vscode.window.registerUriHandler({
      handleUri(uri) {
        if (uri.path === '/stop') { stop(); return; }
        if (uri.path !== '/burst') return;
        const query = new URLSearchParams(uri.query);
        void burst({
          duration: query.has('duration') ? Number(query.get('duration')) : undefined,
          intensity: query.get('intensity') ?? undefined,
          motion: query.get('motion') ?? undefined,
          maxHearts: query.has('maxHearts') ? Number(query.get('maxHearts')) : undefined
        });
      }
    })
  );
  void vscode.commands.executeCommand('setContext', 'loveBomb.running', false);
  warmup();
  return { burst, stop };
}
