/**
 * The few strings byob shows in Chrome's own UI — the toolbar popup and the
 * "needs you" notification — in English or Chinese, following Chrome's UI
 * language. Tool results stay English: they are read by the model.
 */
const en = {
  connected: 'connected',
  notConnected: 'not connected',
  paused: 'paused',
  working: 'working ({n})',
  pause: 'Pause',
  resume: 'Resume',
  pausedNote: "Paused — agents can't use the browser until you resume.",
  notConnectedHint: "The bridge isn't connected. Run `bun run doctor` in your byob folder to see why.",
  waitingForYou: 'Waiting for you',
  groups: 'Agent tab groups',
  noGroups: 'No agent tabs open.',
  recent: 'Recent activity',
  nothingYet: 'Nothing yet.',
  done: 'Done',
  cant: "I can't",
  show: 'Show',
  collapse: 'Collapse',
  expand: 'Expand',
  close: 'Close',
  closeSure: 'Close {n}?',
  tabs: '{n} tabs',
  oneTab: '1 tab',
  running: 'running',
  asks: '{who} asks:',
  needsYou: '{who} needs you',
  answerHere: 'Answer here or in the byob toolbar popup.',
  showTab: 'show tab',
  jumpTo: 'Show this tab',
} as const;

type Dict = Record<keyof typeof en, string>;

const zh: Dict = {
  connected: '已连接',
  notConnected: '未连接',
  paused: '已暂停',
  working: '工作中（{n}）',
  pause: '暂停',
  resume: '继续',
  pausedNote: '已暂停：在你点「继续」之前，agent 都用不了浏览器。',
  notConnectedHint: 'bridge 没连上。在 byob 目录里运行 `bun run doctor` 看看原因。',
  waitingForYou: '等你处理',
  groups: 'Agent 标签组',
  noGroups: '还没有 agent 打开的标签页。',
  recent: '最近操作',
  nothingYet: '暂无。',
  done: '完成',
  cant: '我做不了',
  show: '查看',
  collapse: '折叠',
  expand: '展开',
  close: '关闭',
  closeSure: '关闭 {n} 个？',
  tabs: '{n} 个标签页',
  oneTab: '1 个标签页',
  running: '进行中',
  asks: '{who} 请你：',
  needsYou: '{who} 需要你',
  answerHere: '在这里或 byob 工具栏弹窗里回答。',
  showTab: '切到该标签页',
  jumpTo: '切到这个标签页',
};

export type MsgKey = keyof typeof en;

export function uiLang(): 'zh' | 'en' {
  let lang = 'en';
  try {
    lang = globalThis.chrome?.i18n?.getUILanguage?.() ?? globalThis.navigator?.language ?? 'en';
  } catch {
    // outside an extension context (tests)
  }
  return lang.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

export function t(key: MsgKey, vars: Record<string, string | number> = {}, lang = uiLang()): string {
  const text: string = (lang === 'zh' ? zh : en)[key];
  return text.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
}
