import { readAnimationOptions, type AnimationOptions } from './overlay-controller';

// Match command tokens, never terminal output. Quoted separators are literal;
// compound shell expressions are deliberately excluded because one exit code
// cannot tell us whether an individual command inside the expression succeeded.
export function commandTokens(commandLine: string): string[] | undefined {
  if (!commandLine.trim() || /[\r\n]/.test(commandLine)) return undefined;
  const tokens: string[] = [];
  let token = '', quote = '', hasToken = false;
  const text = commandLine.trim().replace(/^&\s+(?=["'])/, '');
  for (let i = 0; i < text.length; i++) {
    const character = text[i];
    if (character === '`' && text[i + 1]) { token += text[++i]; hasToken = true; continue; }
    if (quote) {
      if (character === quote) quote = '';
      else if (character === '\\' && quote === '"' && text[i + 1] === '"') token += text[++i];
      else token += character;
      hasToken = true;
    } else if (character === '"' || character === "'") { quote = character; hasToken = true; }
    else if (/[;&|<>()]/.test(character)) return undefined;
    else if (/\s/.test(character)) { if (hasToken) tokens.push(token); token = ''; hasToken = false; }
    else { token += character; hasToken = true; }
  }
  if (quote) return undefined;
  if (hasToken) tokens.push(token);
  if (!tokens.length) return undefined;
  tokens[0] = tokens[0].split(/[\\/]/).pop()!.replace(/\.(exe|cmd|bat)$/i, '').toLowerCase();

  // Git global options sit before the subcommand: git -C "my repo" push.
  if (tokens[0] === 'git') {
    let index = 1;
    while (tokens[index]?.startsWith('-')) {
      if (['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--config-env'].includes(tokens[index])) index += 2;
      else if (/^(?:-C|-c).+/.test(tokens[index]) || /^--(?:git-dir|work-tree|namespace|config-env)=/.test(tokens[index]) || ['--no-pager', '--paginate', '--bare', '--no-optional-locks'].includes(tokens[index])) index++;
      else return undefined;
    }
    tokens.splice(1, index - 1);
  }
  return tokens;
}

export function matchesCommand(commandLine: string, prefix: string): boolean {
  const actual = commandTokens(commandLine), expected = commandTokens(prefix);
  if (!actual || !expected || expected.length > actual.length) return false;
  if (actual[0] === 'git' && actual[1] === 'push' && actual.some(token => ['--dry-run', '-n', '--help', '-h'].includes(token))) return false;
  return expected.every((token, index) => token === actual[index]);
}

export function terminalEffect(commandLine: string, exitCode: number | undefined, rules: unknown): AnimationOptions | undefined {
  if (exitCode !== 0 || !Array.isArray(rules)) return undefined;
  for (const rule of rules) {
    if (!rule || typeof rule !== 'object' || typeof rule.command !== 'string') continue;
    if (matchesCommand(commandLine, rule.command)) {
      // Only explicit overrides should replace the user's animation defaults.
      return Object.fromEntries(Object.entries(readAnimationOptions(rule)).filter(([, value]) => value !== undefined));
    }
  }
  return undefined;
}

export function matchesTask(name: string, exitCode: number | undefined, names: unknown): boolean {
  return exitCode === 0 && Array.isArray(names) && names.some(value => value === name || value === '*');
}
