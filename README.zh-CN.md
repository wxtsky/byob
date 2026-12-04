<div align="center">

<img src="assets/logo.svg" alt="byob" width="120"/>

# byob

**Bring Your Own Browser** — 让 AI 助手直接用你正在用的 Chrome。

[![License: MIT](https://img.shields.io/badge/license-MIT-22c55e.svg)](LICENSE) [![MCP](https://img.shields.io/badge/MCP-stdio-0a0a0a.svg)](https://modelcontextprotocol.io) [![Chrome MV3](https://img.shields.io/badge/Chrome-MV3-f59e0b.svg)](https://developer.chrome.com/docs/extensions/mv3/intro/) [![v0.7](https://img.shields.io/badge/v0.7-ready-22c55e.svg)](CHANGELOG.zh-CN.md)

[English](README.md) · **中文**

</div>

---

byob 是一个本地 MCP 服务器，让 AI 编程工具（Claude Code、Codex、Gemini CLI、Cursor 等）直接操作**你正在用的 Chrome** —— 你已经登录的所有网站都能直接用。

```
"看下我 Twitter 时间线，总结前 5 条"
"Google 搜 'mcp protocol spec'，点第一个结果，读出来"
"截图 example.com"
"把我 GitHub 的 session cookie 拿出来，我要 curl 用"
"打开我 Gmail 那个 tab，告诉我有几封未读"
"用我的信息把这个表单填完并提交"
```

|  | WebFetch | 无头 Puppeteer | **byob** |
|---|:-:|:-:|:-:|
| 看登录后的页面 | ❌ | ⚠️ 要手动复制 cookie | ✅ 本来就登录了 |
| 绕过机器人检测 | ❌ | ❌ | ✅ 真人的浏览器 |
| 配置时间 | 0 | 几小时 | **约 5 分钟** |
| 云端费用 | 免费 | 要钱 | 免费 |

跟那些通过 Chrome 远程调试端口接入的工具（DevTools MCP、agent-browser、Playwright `--cdp`）相比：byob 是扩展，**不用开调试端口，也不会每次连接都弹"允许远程调试？"**，本机其他程序也没法借这个口子接管你已登录的浏览器。

---

## 安装

### 一键安装（推荐）

```sh
curl -fsSL https://raw.githubusercontent.com/wxtsky/byob/main/install.sh | bash
```

Windows 请在 Git Bash 或 MSYS2 里运行同一条命令。脚本会自动检查依赖（Node.js ≥ 20、bun、Chrome/Edge/Brave），克隆仓库，构建所有组件，并引导你完成 MCP 注册。如果没装 bun，会按当前系统调用原生安装器。

> 设置 `BYOB_INSTALL_DIR` 可修改安装目录（默认：`~/byob`）。进阶用法：可用 `BYOB_REPO`、`BYOB_REF`、`BYOB_SKIP_SETUP=1` 安装 fork、锁定 ref，或只安装依赖并跳过交互式 setup。

### 手动安装

<details>
<summary>更习惯手动操作？</summary>

需要 **Node.js ≥ 20**、**bun**、**Chrome**，以及任意支持 MCP 的 AI 工具。

```sh
git clone https://github.com/wxtsky/byob
cd byob
bun install
bun run setup
```

</details>

`bun run setup` 是一个交互式安装流程：

1. 选择输出语言（English / 中文）
2. 生成你专属的扩展密钥
3. 构建 Chrome 扩展
4. 把 bridge 和 MCP 服务器各打包成一个文件装进 `~/.byob`，再写入配置让
   Chrome 能和它通信。装好之后就不再依赖仓库目录了；`git pull` 之后再跑一次
   `bun run setup` 就是升级。
5. 问你要配置哪些 AI 工具：Claude Code（内置插件：Skill + 自动启动的
   MCP）、Codex CLI、Gemini CLI，本机装了的默认勾上。用别的工具？见
   [其他 AI 工具](#其他-ai-工具)。

脚本跑完后还有 3 步要手动操作：

### 第 2 步 —— 在 Chrome 里加载扩展

在 Chrome 里打开 `chrome://extensions`。

1. 右上角 → 打开 **开发者模式**
2. 左上角 → 点 **加载已解压的扩展程序**
3. 选终端里打印的目录，类似：
   ```
   /你的路径/byob/packages/extension/output/chrome-mv3
   ```

### 第 3 步 —— 重启 Chrome

**完全退出 Chrome**（Mac 按 `⌘Q` / Windows 关掉所有窗口），然后重新打开。

> 仅关闭标签页或单个窗口不够 —— Chrome 只在启动时读取 Native Messaging 配置。

### 第 4 步 —— 手动注册（setup 里跳过了才需要）

setup 会注册你勾选的工具。跳过了、或者之后才装的，执行对应的命令：

<details open>
<summary><b>Claude Code 插件（推荐）</b></summary>

```sh
claude plugin marketplace add wxtsky/byob
claude plugin install byob@byob --scope user
```

安装后在 Claude Code 中执行 `/reload-plugins`。插件自带
`/byob:control-chrome` Skill，并会自动启动打包好的 MCP；不要再重复注册
第二个 `byob` MCP。

本地开发、不安装插件时：

```sh
claude --plugin-dir /你的路径/byob/plugins/byob
```

</details>

<details>
<summary><b>Claude Code 手动 MCP 备用方案</b></summary>

```sh
claude mcp add byob -s user -- /path/to/node ~/.byob/mcp/byob-mcp.mjs
```

`browser_evaluate` 默认开启；要关掉就在 `-s user` 后加 `-e BYOB_ALLOW_EVAL=0`。

</details>

<details>
<summary><b>Codex CLI</b></summary>

```sh
codex mcp add byob -- /path/to/node ~/.byob/mcp/byob-mcp.mjs
```

Codex 等一次工具调用最多 60 秒，所以 byob 把等待控制在这之内：agent 把标签页交给你（登录、过验证码）时，50 秒后先返回"还在等"，agent 再调一次接着等。

</details>

<details>
<summary><b>Gemini CLI</b></summary>

```sh
gemini mcp add --scope user byob /path/to/node ~/.byob/mcp/byob-mcp.mjs
```

`--scope user` 让所有目录都能用 byob（默认只在执行命令的那个目录生效）。Gemini 每次调工具前会问你；选总是允许 byob 这个服务器，或者在 `byob` 前加 `--trust` 跳过确认。

</details>

> 以上路径为简写，真实路径以 setup 打印的为准。关掉 `browser_evaluate`：Codex 在 `--` 前加 `--env BYOB_ALLOW_EVAL=0`；Gemini 在 `--scope` 前加 `-e BYOB_ALLOW_EVAL=0`。

### 第 5 步 —— 等 setup 自动确认上线

完成第 2、3 步（加载扩展 + ⌘Q 重启 Chrome）后，**setup 会自动检测到 bridge 上线**并打印 `✓ bridge online`，安装就完成了。在 AI 工具中新开一个会话，尝试 _"用 byob ..."_。

如果你手动 Ctrl+C 退出过 setup、或想之后再查状态：

```sh
bun run doctor
```

`bun run doctor` 会在每个 ✗ 下方打印精准的修复指令（比如"⌘Q 重启 Chrome"、"扩展 ID 不一致"等）。

---

## 其他 AI 工具

setup 会帮你注册 Claude Code、Codex CLI 和 Gemini CLI。其他支持 MCP 的工具也能用 —— Cursor、VS Code / Copilot、Windsurf、Cline、OpenCode、Zed、Kiro、Trae、Qwen Code…… 先跑一遍 `bun run setup`，再把下面这句发给那个工具里的 AI：

> 读 https://github.com/wxtsky/byob/blob/main/README.zh-CN.md 里「其他 AI 工具」一节，帮我在这里把 byob 加成 MCP 服务器。

它需要知道的：

- **服务器：** 名字 `byob`，传输方式 stdio（本地命令，没有 URL），加到用户级配置里，而不是某个项目里。
- **命令：** Node.js 20 或更高版本的绝对路径（`which node`；Windows 用 `where node`）。用 Homebrew 或版本管理器的话，选升级后不会失效的路径 —— `/opt/homebrew/bin/node`，别用 `Cellar/`、`versions/` 下面的。
- **参数：** `~/.byob/mcp/byob-mcp.mjs` 的绝对路径，把家目录写全 —— 多数配置不会展开 `~`。Windows 上是 `C:\Users\你\.byob\mcp\byob-mcp.mjs`（写进 JSON 时反斜杠要写两个，或者改用 `/`）。setup 最后会把整条命令打印出来。
- **怎么加：** 工具自带 `mcp add` 命令的（Qwen Code、Kimi、Droid、CodeBuddy……；`<命令> mcp add --help` 看用法）就用它；否则往它的 MCP 配置文件里加一项，文件里其他内容原样保留。

大多数工具是这个格式：

```json
{
  "mcpServers": {
    "byob": {
      "command": "/opt/homebrew/bin/node",
      "args": ["/Users/you/.byob/mcp/byob-mcp.mjs"]
    }
  }
}
```

| 工具 | 位置 | 格式 |
|---|---|---|
| Cursor | `~/.cursor/mcp.json` | 同上 |
| Windsurf | `~/.codeium/windsurf/mcp_config.json` | 同上 |
| Claude Desktop | `~/Library/Application Support/Claude/claude_desktop_config.json`（Windows：`%APPDATA%\Claude\claude_desktop_config.json`） | 同上 |
| Cline / Roo Code | MCP Servers → Configure | 同上 |
| Kiro | `~/.kiro/settings/mcp.json` | 同上 |
| Trae | `~/Library/Application Support/Trae/User/mcp.json` | 同上 |
| Antigravity | `~/.gemini/antigravity/mcp_config.json` | 同上 |
| VS Code | 用户级 `mcp.json`（命令 **MCP: Add Server**） | 把 `"mcpServers"` 换成 `"servers"`，再加 `"type": "stdio"` |
| Copilot CLI | `~/.copilot/mcp-config.json` | 同上，再加 `"type": "local"` 和 `"tools": ["*"]` |
| OpenCode | `~/.config/opencode/opencode.json` | `"mcp": { "byob": { "type": "local", "command": ["/opt/homebrew/bin/node", "/Users/you/.byob/mcp/byob-mcp.mjs"], "enabled": true } }` |
| Zed | `~/.config/zed/settings.json` | 把 `"mcpServers"` 换成 `"context_servers"` |

- **时间限制：** 如果工具限制单次工具调用的时长，放宽到 300 秒以上 —— agent 把标签页交给你（登录、过验证码）时，这次调用会一直等你弄完。
- **检查：** 重新加载工具，调一次 `browser_tabs`；Chrome 和扩展都在运行的话，会列出你打开的标签页。

每个 AI 工具有自己的标签组，按工具和项目命名（"Cursor · shop"）；想自己起名，在服务器的环境变量里设 `BYOB_GROUP`。

---

## 工具列表

定位元素用快照里的**引用**（`[ref=e12]`）、CSS 选择器或坐标。

为了省上下文，会刷新工具列表的 AI 工具（Claude Code、Gemini CLI、Copilot、VS Code）一开始只看到常用工具（工具定义约 1.66 万字符）。下表标了*扩展*的，要 agent 调一次 `browser_enable_tools` 才会出现（通过 `tools/list_changed` 通知客户端）。其他客户端（比如 Codex）看不到后加的工具，所以一开始就拿到全部工具。MCP 服务器环境变量里的 `BYOB_TOOLS=core|full` 可以对任何客户端强制指定。Claude Code 的 Code Mode 下本来就会全部列出（见[下文](#claude-code-的-code-mode)）。

| 工具 | 作用 |
|---|---|
| `browser_snapshot` | 把页面变成带引用的无障碍大纲——可只看交互元素、只看变化、限定范围；iframe（含跨域）直接展开 |
| `browser_find` | 按角色+名字 / 文字 / label / placeholder / testId 查找（iframe 里也能找），可直接点击、填写、勾选 |
| `browser_click` | 点击（真实鼠标事件），支持双击、右键、修饰键；自动等待，并报告跳转 / 新标签 / 弹窗 |
| `browser_type` | 填输入框、文本域、contenteditable（兼容 React/Vue）；可逐键输入；可回车提交 |
| `browser_press_key` | 带真实键码的按键和组合键（`Enter`、`Shift+Tab`、`ControlOrMeta+A`） |
| `browser_hover` / `browser_select` / `browser_scroll` / `browser_drag` | 悬停菜单、原生下拉、页面或容器滚动、HTML5 拖放 |
| `browser_upload_file` | 给 `<input type=file>` 上传本地文件；也可以点"选择文件"按钮上传（不会弹出系统对话框） |
| `browser_batch` | 一次调用执行多步（整张表单填完提交） |
| `browser_wait` | 等元素状态、文字、URL、加载 / 网络空闲；也可以**把标签页交给你**（`user`）：登录、过验证码、确认付款，做完点 Done |
| `browser_read` | 读内容：text / markdown（阅读模式）/ html / links / tables，支持大纲和关键词筛选；能读 **PDF**（要登录才能看的也行）；可一次读多个网址 |
| `browser_screenshot` | 视口 / 整页 / 元素 / 区域截图，图片直接给模型；可标注引用；可和上一张对比、标出变化；可导出 PDF |
| `browser_navigate` | 在后台标签打开网址，后退 / 前进 / 刷新 |
| `browser_tabs` | 列出 / 新建 / 切换 / 关闭标签，搜索历史 |
| `browser_console` | 控制台消息和页面报错（有缓冲） |
| `browser_storage` | Cookie 和 local/sessionStorage 的读、写、清；直接给出 `Cookie:` 请求头，或导出 curl / wget / yt-dlp 能用的 `cookies.txt` |
| `browser_dialog` | 显式处理 alert / confirm / prompt |
| `browser_evaluate` | 在页面主环境里执行 JS（能读页面全局变量，自动等 Promise） |
| `browser_fetch` | 带浏览器登录态直接调网址 / 接口，返回状态、响应头和内容（JSON 自动排版）；`from:"page"` 在标签页里发（同源、带 CSRF），`from:"extension"` 任意网站、不受 CORS 限制；`savePath` 存整个响应 |
| `browser_enable_tools` | 打开下面这些扩展工具 |
| `browser_network` *（扩展）* | 录制流量（摘要 / JSON / HAR）或拦截：屏蔽 / 伪造 / 改写——跨域 iframe 里的请求也算；可以等某个接口返回 |
| `browser_inspect` *（扩展）* | 元素位置 / 状态 / 样式，Web Vitals |
| `browser_emulate` *（扩展）* | 设备、深色模式、地理位置、时区、语言、离线、请求头 |
| `browser_clipboard` *（扩展）* | 读写剪贴板文本 |
| `browser_download_images` *（扩展）* | 下载页面图片 |
| `browser_downloads` *（扩展）* | 点击后下载的文件：等它下完、拿到本地路径（操作本身也会报告它触发的下载） |
| `browser_record` *（扩展）* | 把一个标签页录成 `.webm` 视频（后台标签页也行；start → 操作 → stop） |
| `browser_userscript` *（扩展）* | **常驻脚本**：给匹配的网站挂一段 JS，每次页面加载都自动运行——所有标签页、刷新和重启后都在（相当于内置油猴）；需要你在 byob 详情页打开一次「允许用户脚本」 |

参数定义：[`shared/src/tools.ts`](shared/src/tools.ts)。从 0.4 升级？工具名变了，见[更新日志](CHANGELOG.zh-CN.md#050)。

### Claude Code 的 Code Mode

Claude Code 的 Code Mode 里，模型不再一个一个地调工具，而是写一段 JavaScript 去调。这很适合浏览器活：翻二十个商品页、照着 CSV 填表、反复检查直到页面变化——一个脚本就搞定。（Claude in Chrome 在 Code Mode 里用不了，byob 可以。）

byob 会自动识别 Code Mode（自己的环境变量里有 `CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1`），然后：

- 结果是 JSON，调用直接拿到对象（`.tabId`、`.text`、`.value`、`.json`）；每个工具的说明里写了返回什么。
- 报错也是 JSON：调用会抛异常，`e.detail.error` 就是错误码（`stale_ref`、`timeout` 等）。
- 一开始就列出全部工具：Code Mode 只在脚本查找时才加载工具定义。
- 截图返回文件路径（模型用 `Read` 看）；`inline:true` 直接附上图片。
- 约 40 万字符以内的结果完整返回——数据放在脚本变量里，不进模型上下文；更大的会截短，完整 JSON 存到文件。

```js
const b = new Proxy({}, { get: (_, n) => tools[tools.list().find((t) => t.endsWith(`__browser_${n}`))] });

const urls = ['https://example.com', 'https://example.org'];
const opened = await Promise.all(urls.map((url) => b.navigate({ url })));      // a tab each
const titles = await Promise.all(opened.map(({ tabId }) => b.evaluate({ tabId, expression: 'document.title' })));
titles.map((t) => t.value)
```

同时打开多个网址时每个网址各占一个标签页。MCP 服务器环境变量里的 `BYOB_OUTPUT=json|text`、`BYOB_TOOLS=core|full` 可以覆盖自动识别。

---

## 工作原理

```
AI 工具 → byob-mcp → byob-bridge → Chrome 扩展 → 你的 tab
         (stdio)    (Unix socket) (Native Messaging) (Chrome 调试协议)
```

- byob 自己的页面脚本跑在**隔离环境**（isolated world）里：和页面共享 DOM、不共享 JS——页面上没有 `window.__byob*`、没有 `data-byob-*` 属性，网站既看不到也改不了。
- 引用保存在扩展内存里，绑定 Chrome 的节点 id；页面重新渲染后仍能找回，页面跳转后会明确拒绝（绝不悄悄点到别的元素）。
- 每个 MCP 会话有自己的"工作标签页"。agent 打开的标签页不抢焦点，放进这个会话自己的标签组：按 AI 工具和项目命名（"Claude · byob"、"Codex · thesis"），颜色和别的组错开；想自己起名，在 MCP 服务器环境变量里设 `BYOB_GROUP`。工具栏弹窗里列出这些组，可以逐个显示、折叠或关闭。

全部通信在本地完成，不产生任何对外网络请求。Chrome 关闭后，所有 byob 进程自动退出。

---

## 日常命令

```sh
bun run setup      # 安装、重装，或 git pull 之后升级
bun run doctor     # 检查各环节是否正常
bun run bridges    # 列出在跑的 bridge 进程
bun run logs       # 实时看日志
bun run unsetup    # 卸载
bun run policy     # 查看 / 修改 byob 可以操作哪些网站（参数见"安全"）
```

在 byob 仓库根目录运行。

如果你用的 byob 扩展 ID 和 setup 构建出来的不一样（比如应用商店版、同事打包的版本），用 `bun run setup --extension-id <ID>` 让它也能连上 bridge；这个 ID 会被记住，以后再跑 setup 不用重复加。

---

## 可靠性

- **操作自动等待。** 点击、输入前会等元素出现、可见、位置稳定、可用，并且确实在最上层；失败时说明原因（如"被 `<div#cookie-banner>` 挡住"）。
- **操作会报告后果**——页面跳转（会等加载完）、同页 URL 变化、新开标签、JS 弹窗——agent 不用反复轮询。
- **弹窗不会卡住调用。** 点了会弹 `confirm()` 的按钮，调用立即返回并带上弹窗内容。
- **同一个标签页一次只做一件事。** 两个 agent（或并行调用）操作同一个标签页时会排队，不会把点击和按键搅在一起；处理弹窗、列标签页、看控制台不用排队。
- **端到端取消。** `Ctrl+C` 取消信号沿 MCP → bridge → 扩展 → Chrome 全链传递。
- **睡眠/唤醒恢复。** 合盖再打开后，byob 自动重置调试连接，下次调用从干净状态开始。
- **端到端测试。** 在 Chrome for Testing 上自动跑：`BYOB_E2E=1 bun test e2e`（见[贡献指南](CONTRIBUTING.zh-CN.md)）。

---

## 安全

byob 跑在你自己的电脑上、给你自己的 agent 用，所以 0.7 起**默认全开**，想收紧再自己关：

- `browser_evaluate`（以及 `browser_wait` 的 `fn`）默认开启；不想要就在 MCP 服务器环境变量里设 `BYOB_ALLOW_EVAL=0`。每次调用都记审计日志。
- `file://`、Google / 微软 / Apple 登录页、`chrome://` 默认都不拦（`bun run policy --allow-file off --allow-auth off` 可关）。注意 **Chrome 本身永远不让扩展调试 `chrome://` 页面**，这一步要你自己点。
- 密码 / 验证码 / 银行卡输入框的内容**不再打码**，agent 能读到原值（会进对话记录）。要恢复打码：把 `packages/extension/lib/sensitive.ts` 里的 `REDACT_CREDENTIALS` 改成 `true` 后重新 `bun run setup`。
- **解锁其他扩展的页面**（油猴安装页、钱包弹窗等）和去掉"正在调试此浏览器"横条：用启动参数打开 Chrome，见下面「用启动参数打开 Chrome」。
- **按站点的黑白名单**，只能由你设置，agent 改不了：

  ```sh
  bun run policy --deny "**.chase.com" "mail.proton.me"   # 永远不碰这些
  bun run policy --allow "**.github.com"                  # 或者：只允许这些
  bun run policy --clear-allow --clear-deny                # 清空
  bun run policy --allow-file on                           # 允许 file:// 网址
  ```

  匹配规则：`example.com`（精确）、`*.example.com`（只匹配子域）、`**.example.com`（主域 + 子域）、`*`（全部）。deny 优先于 allow；只要 allow 列表非空就进入白名单模式。检查放在 byob 接管标签页的那一步，所以**所有**工具都受管。
- **JS 弹窗永远不会被自动确认**；confirm 会一直开着，直到 agent 明确处理。
- **随时可以暂停 byob**：点工具栏上的 byob 图标暂停后，所有调用都会被拒绝，只有你自己能恢复。面板里还能看到 agent 最近做了什么（工具、网站、结果——不记录它输入的内容），以及它交给你处理的标签页。
- **交接只在扩展界面里完成。** agent 请你登录或确认时，Done / I can't 按钮在 byob 面板和系统通知里，网页没法替你点。
- 每个用户有独立的扩展密钥，互不干扰。
- socket 权限 `0600`，目录 `0700`，同机其他用户无法访问。
- **零对外网络请求。** 无数据上报、无自动更新检查、无崩溃日志上传。
- Chrome 默认会在页面顶部显示"正在调试此浏览器"横条；用 `--silent-debugger-extension-api` 启动就没有了（见下）。

### 用启动参数打开 Chrome

```sh
~/code/byob/scripts/chrome-unleashed.sh   # 完全退出 Chrome 后，带下面两个参数重新打开
```

- `--extensions-on-chrome-urls`：byob 能操作**其他扩展的页面**（`chrome-extension://…`）。`chrome://` 页面仍然不行（Chrome 154 实测）。
- `--silent-debugger-extension-api`：去掉"正在调试此浏览器"横条。

Chrome 可能在顶部提示"您使用的是不受支持的命令行标记"，点 × 关掉即可。参数只对这次启动有效；用 Dock 里普通的 Chrome 图标打开就恢复原样。

---

## 常见问题

| 现象 | 原因 | 解决 |
|---|---|---|
| `No live bridge` | Chrome 没开或扩展禁用了 | `chrome://extensions` 检查 |
| `cdp_attach_failed` | 那个 tab 开了 DevTools | 关掉 DevTools |
| `url_forbidden` | 被你的站点策略拦下 | `bun run policy` |
| `stale_ref` | 快照之后页面已跳转 | 重新 snapshot |
| `element_covered` | 有横幅 / 弹层挡着 | 先关掉它，或 `force:true` |
| `extension_not_connected` | 扩展断连 | `chrome://extensions` reload |
| 安装后所有操作都失败 | Chrome 未完全重启 | 完全退出 Chrome（`⌘Q`）后重新打开 |

运行 `bun run doctor` 可以获取详细诊断信息，定位具体哪个环节出了问题。

---

## 各平台差异

| 平台 | 自动 | 手动 |
|---|---|---|
| **macOS** | 自动注册选中的 MCP 工具 | 自己开 `chrome://extensions` 加载扩展 |
| **Windows** | 同上 + Native Messaging host 写注册表 | 同 macOS |
| **Linux** | 自动注册选中的 MCP 工具 | 同 macOS |

---

## 了解更多

- [更新日志](CHANGELOG.zh-CN.md)
- [贡献指南](CONTRIBUTING.zh-CN.md)
- [手动发布检查清单](docs/e2e-checklist.md)

MIT 协议。byob 对浏览器权限很大 —— 只在自己的机器和账号上用。
