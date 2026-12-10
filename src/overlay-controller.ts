import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import * as path from 'node:path';
import * as readline from 'node:readline';
import type { Readable, Writable } from 'node:stream';

const COUNTS: Record<string, number> = { subtle: 90, lovely: 230, overload: 420 };

export type OverlayState = 'idle' | 'starting' | 'running';
export interface AnimationOptions {
  duration?: unknown;
  intensity?: unknown;
  motion?: unknown;
  maxHearts?: unknown;
}

export function readAnimationOptions(value: unknown): AnimationOptions {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const options = value as Record<string, unknown>;
  return { duration: options.duration, intensity: options.intensity, motion: options.motion, maxHearts: options.maxHearts };
}

export interface HelperProcess extends EventEmitter {
  stdin: Writable;
  stdout: Readable;
  stderr: Readable;
  exitCode: number | null;
  kill(signal?: NodeJS.Signals | number): boolean;
}
type SpawnProcess = (file: string, args: string[], options: { windowsHide: boolean; stdio: ['pipe', 'pipe', 'pipe'] }) => HelperProcess;
interface ControllerOptions {
  extensionPath: string;
  editorPath: string;
  log?: (message: string) => void;
  spawnProcess?: SpawnProcess;
  startupTimeout?: number;
}

export function normalizeOptions(options: AnimationOptions = {}): { duration: number; count: number; motion: string } {
  const duration = typeof options.duration === 'number' && Number.isFinite(options.duration)
    ? Math.max(3, Math.min(60, options.duration)) : 12;
  const limit = typeof options.maxHearts === 'number' && Number.isFinite(options.maxHearts)
    ? Math.floor(Math.max(24, Math.min(420, options.maxHearts))) : 160;
  return {
    duration,
    count: Math.min(limit, typeof options.intensity === 'string' && Object.hasOwn(COUNTS, options.intensity) ? COUNTS[options.intensity] : COUNTS.lovely),
    motion: typeof options.motion === 'string' && ['auto', 'full', 'reduced'].includes(options.motion) ? options.motion : 'auto'
  };
}

// A small, local stdin/stdout bridge. No server, downloads, or workbench patches.
export class OverlayController extends EventEmitter {
  public state: OverlayState = 'idle';
  private generation = 0;
  private disposed = false;
  private child?: HelperProcess;
  private ready?: Promise<void>;
  private isReady = false;
  private readonly extensionPath: string;
  private readonly editorPath: string;
  private readonly log: (message: string) => void;
  private readonly spawnProcess: SpawnProcess;
  private readonly startupTimeout: number;

  constructor({ extensionPath, editorPath, log = () => {}, spawnProcess = spawn, startupTimeout = 20000 }: ControllerOptions) {
    super();
    this.extensionPath = extensionPath;
    this.editorPath = editorPath;
    this.log = log;
    this.spawnProcess = spawnProcess;
    this.startupTimeout = startupTimeout;
  }

  private setState(state: OverlayState): void {
    this.state = state;
    this.emit('state', state);
  }

  public async warmup(): Promise<void> {
    if (this.disposed) return;
    try { await this.ensureReady(); }
    catch (error) { this.log(`Warmup: ${error instanceof Error ? error.message : String(error)}`); }
  }

  async start(options: AnimationOptions = {}): Promise<void> {
    if (this.disposed) return;
    const request = ++this.generation;
    const { duration, count, motion } = normalizeOptions(options);
    this.setState('starting');
    try {
      await this.ensureReady();
      if (request !== this.generation || this.disposed) return;
      if (!this.child) throw new Error('The heart overlay disconnected. Click the heart to try again.');
      this.child.stdin.write(`burst\t${request}\t${duration}\t${count}\t${motion}\n`);
      this.setState('running');
    } catch (error) {
      if (request !== this.generation || this.disposed) return;
      this.setState('idle');
      this.emit('failure', error instanceof Error ? error : new Error(String(error)));
    }
  }

  public stop(): void {
    ++this.generation;
    if (this.child && this.isReady && !this.child.stdin.destroyed) this.child.stdin.write('stop\n');
    this.setState('idle');
  }

  private ensureReady(): Promise<void> {
    if (this.ready) return this.ready;
    this.isReady = false;
    const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const child = this.spawnProcess(powershell, [
      '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-STA',
      '-File', path.join(this.extensionPath, 'native', 'Start-Hearts.ps1'),
      '-EditorPath', this.editorPath, '-ParentId', String(process.pid)
    ], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    this.child = child;
    let stderr = '';
    let rejectStartup!: (reason: Error) => void;
    let timeout: NodeJS.Timeout | undefined;
    this.ready = new Promise<void>((resolve, reject) => {
      rejectStartup = reject;
      timeout = setTimeout(() => {
        reject(new Error('The heart overlay took too long to start. See the Love Bomb output for details.'));
        child.kill();
      }, this.startupTimeout);
      const lines = readline.createInterface({ input: child.stdout });
      lines.on('line', (line) => {
        this.log(line);
        if (this.child !== child) return;
        if (line === 'ready') {
          clearTimeout(timeout);
          this.isReady = true;
          resolve();
        } else if (line === `finished\t${this.generation}` && this.state === 'running') {
          this.setState('idle');
        } else if (line.startsWith('error\t')) {
          const parts = line.split('\t');
          const correlated = parts.length >= 3 && /^\d+$/.test(parts[1]);
          if (correlated && Number(parts[1]) !== this.generation) return;
          const error = new Error(parts.slice(correlated ? 2 : 1).join('\t'));
          if (!this.isReady) reject(error);
          else { this.setState('idle'); this.emit('failure', error); }
        }
      });
      child.once('close', () => lines.close());
    });
    child.stderr.on('data', (data) => { stderr = (stderr + data).slice(-8000); this.log(String(data)); });
    child.stdin.on('error', (error) => {
      this.log(`Overlay input: ${error.message}`);
      child.kill();
    });
    child.once('error', (error) => { clearTimeout(timeout); rejectStartup(error); });
    child.once('close', (code) => {
      clearTimeout(timeout);
      const wasReady = this.isReady;
      if (this.child !== child) return;
      this.child = this.ready = undefined;
      this.isReady = false;
      const error = new Error(stderr.trim() || `The Windows heart overlay exited (code ${code}).`);
      if (!wasReady) rejectStartup(error);
      else if (!this.disposed && this.state !== 'idle') { this.setState('idle'); this.emit('failure', error); }
    });
    return this.ready;
  }

  public dispose(): void {
    this.disposed = true;
    this.stop();
    const child = this.child;
    if (child) {
      if (!child.stdin.destroyed) child.stdin.end('exit\n');
      const cleanup = setTimeout(() => { if (child.exitCode === null) child.kill(); }, 1500);
      cleanup.unref();
    }
    this.removeAllListeners();
  }
}
