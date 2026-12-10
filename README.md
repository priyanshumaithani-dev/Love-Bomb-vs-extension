# Love Bomb 💗

Click the pink **♥ Love Bomb** button in the bottom-right status bar. Your whole VS Code window fills with soft pink hearts, tiny sparkles, and gently twirling love. Keep coding while they float past.

![Love Bomb preview: pink hearts and tiny sparkles floating across the VS Code editor, sidebar, and toolbar](media/love-bomb-demo.gif)

*A little love for your code. Click **♥ Love Bomb** or press **Ctrl+Alt+Shift+H** to start; **Esc** to stop.*

- Hearts float over the editor, sidebar, tabs, and terminal.
- Soft pink gradients, little highlights, different sizes, and gentle swaying.
- Click the button again or press **Escape** to stop. Hearts fade away after 12 seconds by default.
- The overlay follows your window as you move or resize it, and hides when you switch apps.
- Mouse clicks and typing pass straight through the animation.
- Local only. No accounts, network requests, telemetry, or changes to VS Code's installed files.
- Edit the button's text, icon, color, position, and visibility without rebuilding.
- Celebrate successful terminal commands and tasks, or call the effect from another extension.

## Try it

1. Open this folder in **VS Code 1.93+ desktop on Windows 10/11** and run `npm install` once.
2. Press **F5** (Run Love Bomb). A new Extension Development Host window opens.
3. In that new window, click **♥ Love Bomb** at the bottom right, or the heart icon in the editor toolbar.

Also available from the Command Palette:

| Command | Action |
| --- | --- |
| Love Bomb: Toggle Hearts | Start or stop the hearts |
| Love Bomb: Shower Me With Hearts | Start a fresh shower |
| Love Bomb: Stop Hearts | Stop immediately |
| Love Bomb: Customize Button | Edit text, icon, color, and position |
| Love Bomb: Animation and Trigger Settings | Configure animation and automatic celebrations |

**Shortcut:** `Ctrl+Alt+Shift+H` to toggle; `Escape` to stop.

## Install

Run `npm run package`, then in VS Code run **Extensions: Install from VSIX…** and choose `love-bomb-0.2.0.vsix`. The status-bar heart appears after activation. Packaging uses a temporary Node 22 toolchain through npm because current VSCE requires Node 22; the extension itself has no npm runtime dependencies.

## Make it yours

Run **Love Bomb: Customize Button** from the Command Palette, or hover the status-bar heart and click **Customize button**. Changes apply immediately. More options are available in Settings:

```json
{
  "loveBomb.duration": 12,
  "loveBomb.intensity": "lovely",
  "loveBomb.motion": "auto",
  "loveBomb.performance.maxHearts": 150,
  "loveBomb.button.label": "Send love",
  "loveBomb.button.activeLabel": "Feeling loved",
  "loveBomb.button.icon": "heart-filled",
  "loveBomb.button.color": "#ff91c1",
  "loveBomb.button.alignment": "right",
  "loveBomb.button.showInStatusBar": true,
  "loveBomb.button.showInEditorTitle": true,
  "loveBomb.button.showInSourceControl": false
}
```

Duration accepts 3–60 seconds. Intensity can be `subtle`, `lovely`, or `overload`. Motion can be `auto`, `full`, or `reduced`; auto respects Windows' animation preference.

Set the label to `""` for an icon-only button. Toolbar icons use VS Code's standard heart icon; the custom text, color, and Codicon apply to the status-bar button. `loveBomb.button.priority` adjusts ordering among nearby status-bar items.

## Celebrate successful commands and tasks

Successful **`git push` in VS Code's integrated terminal** triggers hearts by default. The extension observes shell-integration completion events; it never runs or retries the Git command itself. Failed, canceled, unknown-exit-code, and dry-run pushes do not celebrate. This observer does not detect pushes made through the built-in Source Control UI or external terminals.

Add as many command prefixes or VS Code task names as you like:

```json
{
  "loveBomb.triggers.enabled": true,
  "loveBomb.triggers.terminalCommands": [
    { "command": "git push", "duration": 6 },
    { "command": "npm test", "intensity": "subtle", "maxHearts": 90 },
    { "command": "npm run build", "duration": 4 }
  ],
  "loveBomb.triggers.tasks": ["build", "test"]
}
```

Command prefixes match complete tokens, including optional trailing arguments. Quoted executable paths, `git.exe`, and Git's `-C` / `-c` options are supported. Compound expressions such as `git push; echo done` are excluded because the shell's final exit code cannot prove that the push succeeded. Run the push as its own command. Terminal detection requires [VS Code shell integration](https://code.visualstudio.com/docs/terminal/shell-integration); if completion is not detected, check `terminal.integrated.shellIntegration.enabled` and restart that terminal. Task triggers require exit code 0 and match exact task names; `"*"` matches all tasks.

If a command finishes while another app is active, the celebration waits up to 30 seconds for this VS Code window to regain focus. **Stop Hearts** cancels a waiting celebration. Disable all automatic effects with `loveBomb.triggers.enabled: false`.

## Reuse the effect anywhere

The button is a client of the reusable **`loveBomb.burst`** command. Bind it to your own shortcut with per-use options:

```json
{
  "key": "ctrl+alt+l",
  "command": "loveBomb.burst",
  "args": { "duration": 5, "intensity": "subtle", "maxHearts": 90 }
}
```

From another extension:

```ts
await vscode.commands.executeCommand('loveBomb.burst', { duration: 5 });
await vscode.commands.executeCommand('loveBomb.stop');

// Or activate the extension and use its exported API.
const love = vscode.extensions.getExtension('priyanshu-dev.love-bomb');
const api = await love?.activate();
await api?.burst({ duration: 5, intensity: 'subtle' });
```

To run a VS Code command and celebrate after its returned promise resolves, bind `loveBomb.run` with `{ "command": "your.command.id", "args": [], "effect": { "duration": 5 } }`. A rejected command does not celebrate. Some commands handle errors internally or resolve before their work finishes; use terminal/task completion triggers when an exit code is needed to establish success.

An external tool or script can open `vscode://priyanshu-dev.love-bomb/burst?duration=5&intensity=subtle` or `vscode://priyanshu-dev.love-bomb/stop`. For example, after you install the VSIX:

```powershell
code --open-url 'vscode://priyanshu-dev.love-bomb/burst?duration=5'
```

Use `vscode-insiders://` with VS Code Insiders. VS Code routes extension URIs to a chosen window; the same focus and animation rules apply.

## How the whole-window effect works

VS Code's public webview API is confined to editor/view regions. This Windows version instead starts a bundled WPF overlay through Windows PowerShell 5.1. The transparent, non-activating, click-through window is attached to the foreground VS Code window; it does not patch the workbench or enable a debugging port.

Heart gradients and glints are rasterized once into frozen sprites. Each particle keeps its drawing and transform for its lifetime; frames only update existing transform matrices. The animation no longer rebuilds hundreds of gradient shapes, draw instructions, and transform objects every frame. Motion uses elapsed time, duplicate composition callbacks are skipped, and rendering stops entirely when hidden or finished. The helper and sprites are prepared at startup by default; set `loveBomb.performance.prewarm` to `false` to load them on the first click instead. The helper exits when the extension host disconnects or closes.

Windows PowerShell and .NET Framework WPF must be available (normally included with Windows 10/11). Managed machines that prohibit PowerShell or runtime C# compilation may block the helper; errors appear in **Output → Love Bomb**. macOS, Linux, and browser-based VS Code are not supported by this version. Remote workspaces work when this extension runs locally on the Windows UI side.

If your machine still struggles, reduce `loveBomb.performance.maxHearts` to 90 or select `subtle` intensity. The default particle limit is 160; raise it to 420 for the full overload preset. Large high-DPI windows and remote desktop sessions can still limit transparent-window performance.

## Development

The extension and bridge use strict TypeScript. Install development tools once with `npm install`; the packaged extension has no runtime npm dependencies.

```sh
npm run check
npm test
npm run compile
npm run test:native
npm run benchmark
npm run package
```

- `src/extension.ts` — VS Code commands, toolbar button, settings, and status bar.
- `src/overlay-controller.ts` — local helper lifecycle and message bridge.
- `src/button.ts` — live button settings and the customization picker.
- `src/trigger-matcher.ts` — command matching and success checks.
- `native/Start-Hearts.ps1` — loads the Windows renderer.
- `native/HeartOverlay.cs` — transparent window, particles, and window tracking.
- `test/` — lifecycle, configuration, command/API, URI, terminal, and task checks.

The native smoke test checks real C# compilation, readiness, input validation, and shutdown on Windows. The renderer benchmark paints 120 offscreen frames at 1440×900 with 230 particles and reports time and allocations; it is a software-rendering comparison, not a measurement of on-screen FPS.

The placeholder publisher is `priyanshu-dev`; use your own Marketplace publisher ID before publishing.
