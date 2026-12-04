import { describe, expect, test } from 'bun:test';
import { pathToFileURL } from 'node:url';
import { projectFromRoot, projectName } from './session.js';

describe('session project name', () => {
  const home = '/Users/me';

  test('a folder name, but not the filesystem root or home', () => {
    expect(projectName('/Users/me/code/byob', home)).toBe('byob');
    expect(projectName('/Users/me/论文/无关项功耗优化', home)).toBe('无关项功耗优化');
    expect(projectName('/', home)).toBeUndefined();
    expect(projectName('/Users/me', home)).toBeUndefined();
    expect(projectName('/Users/me/', home)).toBeUndefined();
    expect(projectName(undefined, home)).toBeUndefined();
  });

  test('from an MCP root: its name, else its file URI', () => {
    expect(projectFromRoot({ uri: 'file:///Users/me/code/app', name: 'My App' }, home)).toBe('My App');
    expect(projectFromRoot({ uri: pathToFileURL('/Users/me/code/app').href }, home)).toBe('app');
    expect(projectFromRoot({ uri: pathToFileURL('/Users/me').href }, home)).toBeUndefined();
    expect(projectFromRoot({ uri: 'https://example.com/x' }, home)).toBeUndefined();
    expect(projectFromRoot(undefined, home)).toBeUndefined();
  });
});
