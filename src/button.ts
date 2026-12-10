import * as vscode from 'vscode';
import type { OverlayState } from './overlay-controller';

export class HeartButton implements vscode.Disposable {
  private item?: vscode.StatusBarItem;
  private state: OverlayState = 'idle';
  private readonly changes: vscode.Disposable;

  constructor() {
    this.changes = vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration('loveBomb.button')) this.rebuild();
    });
    this.rebuild();
  }

  public setState(state: OverlayState): void { this.state = state; this.render(); }

  private rebuild(): void {
    this.item?.dispose();
    const settings = vscode.workspace.getConfiguration('loveBomb.button');
    this.item = vscode.window.createStatusBarItem('loveBomb', settings.get('alignment') === 'left' ? vscode.StatusBarAlignment.Left : vscode.StatusBarAlignment.Right, settings.get('priority', 100));
    this.item.name = 'Love Bomb';
    this.item.command = 'loveBomb.toggle';
    this.render();
  }

  private render(): void {
    if (!this.item) return;
    const settings = vscode.workspace.getConfiguration('loveBomb.button');
    const active = this.state !== 'idle';
    const icon = settings.get('icon', 'heart-filled');
    const label = active ? settings.get('activeLabel', 'Feeling loved') : settings.get('label', 'Love Bomb');
    this.item.text = `${this.state === 'starting' ? '$(loading~spin)' : `$(${icon})`}${label ? ` ${label}` : ''}`;
    this.item.color = settings.get('color', '#ff91c1');
    this.item.accessibilityInformation = { label: active ? 'Stop Love Bomb hearts' : `Love Bomb ${label}. Start hearts.` };
    const tooltip = new vscode.MarkdownString(active ? 'Click to stop the hearts · **Esc**' : 'Fill your window with pink hearts · **Ctrl+Alt+Shift+H**');
    tooltip.appendMarkdown('\n\n[Customize button](command:loveBomb.customize) · [Animation & triggers](command:loveBomb.settings)');
    tooltip.isTrusted = { enabledCommands: ['loveBomb.customize', 'loveBomb.settings'] };
    this.item.tooltip = tooltip;
    if (settings.get('showInStatusBar', true)) this.item.show(); else this.item.hide();
  }

  public dispose(): void { this.changes.dispose(); this.item?.dispose(); }
}

export async function customizeButton(): Promise<void> {
  const settings = vscode.workspace.getConfiguration('loveBomb.button');
  const choice = await vscode.window.showQuickPick([
    { label: '$(symbol-string) Button text', key: 'label', description: settings.get('label', 'Love Bomb') },
    { label: '$(heart-filled) Button icon', key: 'icon', description: settings.get('icon', 'heart-filled') },
    { label: '$(symbol-color) Button color', key: 'color', description: settings.get('color', '#ff91c1') },
    { label: '$(arrow-swap) Button position', key: 'alignment', description: settings.get('alignment', 'right') },
    { label: '$(settings-gear) All button settings', key: 'settings' }
  ], { title: 'Make your heart button yours', placeHolder: 'Changes apply immediately' });
  if (!choice) return;
  if (choice.key === 'settings') { await vscode.commands.executeCommand('workbench.action.openSettings', 'loveBomb.button'); return; }
  const value = choice.key === 'alignment'
    ? await vscode.window.showQuickPick(['left', 'right'], { title: 'Status bar position' })
    : await vscode.window.showInputBox({
      title: choice.label.replace(/\$\([^)]+\)\s*/, ''),
      value: settings.get<string>(choice.key, ''),
      prompt: choice.key === 'icon' ? 'Codicon name, for example heart-filled, heart, sparkle, or rocket' : choice.key === 'color' ? 'A hex color, for example #ff91c1' : 'Leave empty for an icon-only button',
      validateInput: input => choice.key === 'icon' && !/^[a-z0-9-]+$/.test(input) ? 'Enter a Codicon name without $( ).'
        : choice.key === 'color' && !/^#[\da-f]{6}$/i.test(input) ? 'Use a six-digit hex color, such as #ff91c1.'
          : choice.key === 'label' && (input.length > 40 || /[\r\n]/.test(input)) ? 'Use a single line of at most 40 characters.' : undefined
    });
  if (value !== undefined) await settings.update(choice.key, value, vscode.ConfigurationTarget.Global);
}
