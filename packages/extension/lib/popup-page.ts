/// <reference lib="dom" />
/** The toolbar popup (entrypoints/popup.html). State lives in the service worker (toolbar.ts). */
import type { PopupRequest, PopupState } from './toolbar.js';
import { t, uiLang } from './i18n.js';

type WithoutTarget<T> = T extends unknown ? Omit<T, 'target'> : never;
type Op = WithoutTarget<PopupRequest>;

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

/** Last state drawn: the 1 s poll only redraws when something changed, so a click never lands on a button being replaced. */
let drawn = '';
/** "Close" asks once: the group and when it asked. */
let confirmClose: { groupId: number; at: number } | null = null;
const CONFIRM_MS = 3000;

async function send(op: Op): Promise<void> {
  const s = (await chrome.runtime.sendMessage({ target: 'byob-popup', ...op })) as PopupState | { error: string } | undefined;
  if (s && !('error' in s)) render(s);
}

function time(ms: number): string {
  const d = new Date(ms);
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function button(label: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', cls, label);
  b.onclick = (ev) => {
    ev.stopPropagation();
    onClick();
  };
  return b;
}

/** Tool names as the agent knows them: pressKey → press_key. */
function toolName(command: string): string {
  return command.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

function colorVar(color: string | undefined): string | null {
  return color ? `var(--g-${color})` : null;
}

function render(s: PopupState): void {
  const pendingConfirm = confirmClose && Date.now() - confirmClose.at < CONFIRM_MS ? confirmClose.groupId : null;
  const key = JSON.stringify([s, pendingConfirm]);
  if (key === drawn) return;
  drawn = key;

  // Header
  const dot = $('dot');
  dot.classList.toggle('on', s.connected && !s.paused && !s.running);
  dot.classList.toggle('busy', s.connected && !s.paused && s.running > 0);
  $('status').textContent = !s.connected ? t('notConnected') : s.paused ? t('paused') : s.running ? t('working', { n: s.running }) : t('connected');
  $('version').textContent = `v${s.version}`;
  const pause = $<HTMLButtonElement>('pause');
  pause.textContent = s.paused ? t('resume') : t('pause');
  pause.setAttribute('aria-pressed', String(s.paused));
  pause.onclick = () => void send({ op: 'pause', paused: !s.paused });
  const hint = $('hint');
  hint.hidden = s.connected && !s.paused;
  hint.textContent = !s.connected ? t('notConnectedHint') : s.paused ? t('pausedNote') : '';

  // Colour of each agent's group, by title, for the activity dots.
  const colorOf = new Map<string, string>();
  for (const g of s.groups) if (!colorOf.has(g.session)) colorOf.set(g.session, g.color);

  // Waiting for you
  $('hHandoffs').textContent = t('waitingForYou');
  const box = $('handoffs');
  box.replaceChildren();
  $('handoffSection').hidden = s.handoffs.length === 0;
  for (const h of s.handoffs) {
    const card = el('div', 'handoff');
    if (h.from) card.append(el('div', 'who', t('asks', { who: h.from })));
    card.append(el('p', '', h.message));
    const where = el('div', 'where', `${h.title || 'tab'}${h.host ? ` — ${h.host}` : ''} (${t('showTab')})`);
    where.onclick = () => void send({ op: 'focus', id: h.id });
    card.append(where);
    const row = el('div', 'row');
    row.append(
      button(t('cant'), '', () => void send({ op: 'answer', id: h.id, answer: 'declined' })),
      button(t('done'), 'primary', () => void send({ op: 'answer', id: h.id, answer: 'done' })),
    );
    card.append(row);
    box.append(card);
  }

  // Agent tab groups
  $('hGroups').textContent = t('groups');
  const groups = $('groups');
  groups.replaceChildren();
  if (!s.groups.length) groups.append(el('li', 'empty', t('noGroups')));
  for (const g of s.groups) {
    const li = el('li', 'group');
    const c = colorVar(g.color);
    if (c) li.style.setProperty('--c', c);
    const sw = el('span', 'swatch');
    sw.setAttribute('aria-hidden', 'true');
    const text = el('span', 'gtext');
    text.append(el('span', 'gtitle', g.title), el('span', 'gmeta', g.tabs === 1 ? t('oneTab') : t('tabs', { n: g.tabs })));
    const actions = el('span', 'gactions');
    const asking = pendingConfirm === g.groupId;
    actions.append(
      button(t('show'), '', () => void send({ op: 'group', groupId: g.groupId, action: 'show' })),
      button(g.collapsed ? t('expand') : t('collapse'), '', () => void send({ op: 'group', groupId: g.groupId, action: 'toggle' })),
      button(asking ? t('closeSure', { n: g.tabs }) : t('close'), asking ? 'confirm' : 'danger', () => {
        if (asking) {
          confirmClose = null;
          void send({ op: 'group', groupId: g.groupId, action: 'close' });
        } else {
          confirmClose = { groupId: g.groupId, at: Date.now() };
          render(s);
        }
      }),
    );
    li.append(sw, text, actions);
    groups.append(li);
  }

  // Recent activity
  $('hRecent').textContent = t('recent');
  const list = $('activity');
  list.replaceChildren();
  if (!s.activity.length) list.append(el('li', 'empty', t('nothingYet')));
  for (const a of s.activity) {
    const li = el('li', a.tabId !== undefined ? 'link' : '');
    if (a.tabId !== undefined) {
      li.title = a.session ? `${a.session} — ${t('jumpTo')}` : t('jumpTo');
      li.onclick = () => void send({ op: 'tab', tabId: a.tabId! });
    } else if (a.session) {
      li.title = a.session;
    }
    li.append(el('span', 't', time(a.startedAt)));
    const what = el('span', 'cmd');
    const dot = el('span', 'adot');
    const c = colorVar(a.session ? colorOf.get(a.session) : undefined);
    if (c) dot.style.setProperty('--c', c);
    what.append(dot, document.createTextNode(toolName(a.command)));
    if (a.host) what.append(el('span', 'host', ` · ${a.host}`));
    li.append(what);
    li.append(
      a.ms === undefined ? el('span', 'r run', t('running'))
        : a.ok ? el('span', 'r ok', a.ms < 1000 ? `${a.ms}ms` : `${(a.ms / 1000).toFixed(1)}s`)
        : el('span', 'r bad', a.errorCode ?? 'error'),
    );
    list.append(li);
  }
}

document.documentElement.lang = uiLang() === 'zh' ? 'zh-CN' : 'en';
void send({ op: 'state' });
setInterval(() => void send({ op: 'state' }), 1000);
