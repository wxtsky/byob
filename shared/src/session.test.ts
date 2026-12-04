import { describe, expect, test } from 'bun:test';
import { DEFAULT_GROUP_TITLE, normalizeSession, sessionTitle } from './session.js';

describe('session', () => {
  test('normalizeSession keeps known string fields and needs an id', () => {
    expect(normalizeSession(undefined)).toBeUndefined();
    expect(normalizeSession({ client: 'Claude' })).toBeUndefined();
    expect(normalizeSession(['x'])).toBeUndefined();
    expect(normalizeSession({ id: 'a1', client: 'Claude', project: 'byob', extra: 1, title: 3 })).toEqual({
      id: 'a1',
      client: 'Claude',
      project: 'byob',
    });
  });

  test('control characters and long values are tamed', () => {
    const s = normalizeSession({ id: 'x', client: 'Cl\naude\u0007', project: 'p'.repeat(80) })!;
    expect(s.client).toBe('Cl aude');
    expect([...s.project!].length).toBe(40);
    expect(s.project!.endsWith('…')).toBe(true);
  });

  test('sessionTitle: user title, then client · project, then byob', () => {
    expect(sessionTitle(undefined)).toBe(DEFAULT_GROUP_TITLE);
    expect(sessionTitle({ id: 'x' })).toBe(DEFAULT_GROUP_TITLE);
    expect(sessionTitle({ id: 'x', client: 'Codex' })).toBe('Codex');
    expect(sessionTitle({ id: 'x', project: 'thesis' })).toBe('thesis');
    expect(sessionTitle({ id: 'x', client: 'Claude', project: '无关项功耗优化' })).toBe('Claude · 无关项功耗优化');
    expect(sessionTitle({ id: 'x', client: 'Claude', project: 'byob', title: 'Research' })).toBe('Research');
    expect([...sessionTitle({ id: 'x', client: 'Claude', project: 'a-very-long-project-folder-name-indeed' })].length).toBe(32);
  });
});
