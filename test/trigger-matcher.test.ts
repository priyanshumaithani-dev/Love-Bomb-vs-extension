import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { commandTokens, matchesCommand, terminalEffect, matchesTask } from '../src/trigger-matcher';

test('matches complete command tokens, arguments, and Windows executables', () => {
  for (const command of ['git push', 'git push origin main', 'git.exe push -u origin main', ' & "C:\\Program Files\\Git\\bin\\git.exe" push origin main', 'git -C "my repo" -c color.ui=always push', 'git --git-dir=.git push']) {
    assert.equal(matchesCommand(command, 'git push'), true, command);
  }
  for (const command of ['echo git push', 'git pushy', 'git pull', 'git --version push', 'git push --dry-run', 'git push -n', 'git push --help', '"git push"']) {
    assert.equal(matchesCommand(command, 'git push'), false, command);
  }
  assert.equal(matchesCommand('npm.cmd run build -- --prod', 'npm run build'), true);
});

test('quoted separators are literal and compound expressions are excluded', () => {
  assert.deepEqual(commandTokens('npm test -- --name "a;b"'), ['npm', 'test', '--', '--name', 'a;b']);
  for (const command of ['git push; echo done', 'git push && npm test', 'git push | cat', 'git push\necho done', 'git push > log.txt', 'git push "unterminated']) {
    assert.equal(matchesCommand(command, 'git push'), false, command);
  }
});

test('only successful commands matching a rule produce effects', () => {
  const rules = [{ command: 'git push' }, { command: 'npm test', duration: 5, intensity: 'subtle', maxHearts: 60 }];
  assert.deepEqual(terminalEffect('git push origin main', 0, rules), {});
  assert.deepEqual(terminalEffect('npm test', 0, rules), { duration: 5, intensity: 'subtle', maxHearts: 60 });
  assert.equal(terminalEffect('git push', 1, rules), undefined);
  assert.equal(terminalEffect('git push', undefined, rules), undefined);
  assert.equal(terminalEffect('npm run build', 0, rules), undefined);
  assert.equal(terminalEffect('git push', 0, [null, {}, { command: 1 }]), undefined);
});

test('task names and wildcard only celebrate confirmed success', () => {
  assert.equal(matchesTask('build', 0, ['build']), true);
  assert.equal(matchesTask('anything', 0, ['*']), true);
  assert.equal(matchesTask('rebuild', 0, ['build']), false);
  assert.equal(matchesTask('build', 1, ['*']), false);
  assert.equal(matchesTask('build', undefined, ['build']), false);
});
