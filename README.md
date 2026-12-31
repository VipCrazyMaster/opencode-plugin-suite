# opencode-plugin-suite

**OpenCode 2.x 插件套装 / OpenCode 2.x plugin suite** — maintained by [VipCrazyMaster](https://github.com/VipCrazyMaster).

[中文](#中文说明) · [English](#english)

---

## 界面预览 / Screenshots

<p align="center">
  <a href="assets/bottom-bar-cache-tps.jpg"><img src="assets/bottom-bar-cache-tps.jpg" width="100%" alt="底部状态栏：缓存命中率、当前会话 Tokens、首 Token 耗时与实时 Token 速度"></a><br/>
  <sub><b>底部状态栏 / Bottom status bar</b> — 缓存命中率、当前会话 Tokens、首 Token 耗时与实时 Token 速度 / Cache hit rate, session tokens, TTFT and live token speed.</sub>
</p>

<table align="center">
<tr>
<td valign="top" width="55%">
  <a href="assets/sidebar-overview.png"><img src="assets/sidebar-overview.png" width="100%" alt="侧栏总览：固定标题、Context 进度、MCP/SKILL 栏与技能列表"></a><br/>
  <sub><b>侧栏总览 / Sidebar overview</b> — 固定标题与消息入口、Context 进度、MCP/SKILL 栏、技能列表。</sub>
  <br/><br/>
  <a href="assets/skills-manager.png"><img src="assets/skills-manager.png" width="100%" alt="Skills 管理器：MCP / Skill / Filter / Settings"></a><br/>
  <sub><b>Skills 管理器 / Skills manager</b> — MCP、Skill、Filter、Settings 分页管理。</sub>
  <br/><br/>
  <a href="assets/automation-sidebar.png"><img src="assets/automation-sidebar.png" width="100%" alt="定时任务侧栏：折叠、刷新与新建控件"></a><br/>
  <sub><b>定时任务侧栏 / Automations sidebar</b> — 目录级任务列表、状态标记、下次触发时间/上次结果、刷新与新建。</sub>
</td>
<td valign="top" width="45%">
  <a href="assets/session-messages.png"><img src="assets/session-messages.png" width="100%" alt="Session Messages：可搜索的历史消息内联面板与跳转"></a><br/>
  <sub><b>Session Messages 历史面板</b> — 按日期分组、编号、搜索过滤、键盘/鼠标选择并跳转到任意用户消息。</sub>
  <br/><br/>
  <a href="assets/automation-settings.png"><img src="assets/automation-settings.png" width="100%" alt="定时任务设置：自动隐藏、折叠、显示已完成、语言与最大显示行数"></a><br/>
  <sub><b>定时任务设置 / Automation settings</b> — 自动隐藏、折叠、显示已完成、界面语言、最大显示行数与确认删除。</sub>
</td>
</tr>
</table>

<p align="center">
  <a href="assets/smart-todo.png"><img src="assets/smart-todo.png" width="58%" alt="Todo 列表：折叠标题、完成进度、状态标记与多行自动换行任务"></a><br/>
  <sub><b>Todo 列表 / Smart Todo</b> — 标题进度 <code>2/5</code>、<code>[✓]</code>/<code>[•]</code>/<code>[ ]</code> 状态标记、完整自动换行与完成后自动隐藏。</sub>
</p>

## 中文说明

使用 OpenCode 时，你只需要安装 **opencode-plugin-suite** 套装，就能一站式满足你在 TUI 中对历史会话、上下文占用、MCP 与 Skills 的统筹管理，以及实时 Token 速度、当前会话 Tokens 和缓存命中率等需求。建议搭配 **OMO-Slim** 在 **PyCharm** 中使用，借助 PyCharm 的 MCP 工具进一步节省 Token。

旧版的单插件仓库已停止维护并归档；现在所有插件统一放在本仓库的 `packages/` 目录下，共享同一个发布与问题追踪入口。

### 插件包

| 包 | 目录 | 功能 | 旧仓库 |
|---|---|---|---|
| `opencode-skills-mcp-tui` | `packages/skills-mcp` | MCP + Skills 侧栏：加载状态、预览、Token 估算、重连控制、管理对话框 | `VipCrazyMaster/opencode-skills-mcp-tui` |
| `@streetturtle/opencode-context-progress` | `packages/context-progress` | Context 用量进度条组件（源自 [`streetturtle/opencode-better-sidebar`](https://github.com/streetturtle/opencode-better-sidebar)） | `VipCrazyMaster/opencode-better-sidebar` |
| `opencode-title-messages` | `packages/title-messages` | 固定标题入口、消息计数时钟与内联可搜索历史消息面板 | —（随套件首次发布） |
| `opencode-cache-and-tps` | `packages/cache-and-tps` | 底部状态栏 + 侧栏面板：缓存命中率、TTFT、TPS（衍生自 [`doorlockdoor/opencode-cache-and-tps`](https://github.com/doorlockdoor/opencode-cache-and-tps) / [`Hotakus/opencode-visual-cache`](https://github.com/Hotakus/opencode-visual-cache)） | `VipCrazyMaster/opencode-cache-and-tps` |
| `opencode-smart-todo` | `packages/smart-todo` | 侧栏 Todo 列表，支持折叠、完整展开与完成后自动隐藏 | `VipCrazyMaster/opencode-smart-todo` |
| `opencode-automation-sidebar` | `packages/automation-sidebar` | 定时任务/Automations 侧栏：查看、管理与调度原生 Automations | `VipCrazyMaster/opencode-automation-sidebar` |
| `opencode-omo-model-sync` | `packages/omo-model-sync` | Server 插件：把 OMO-Slim / CC Switch 的 agent 模型同步到 agent markdown、会话和 session preset | `VipCrazyMaster/opencode-omo-model-sync` |

每个包保留独立的 `package.json`、`exports`、构建/测试配置、`LICENSE` 与上游署名。

### 重点插件功能

- **Smart Todo（`packages/smart-todo`）**
  - 复用 OpenCode 原生 `todowrite`：读取当前会话在 revert 边界之前最后一次成功执行的 `todowrite` 任务列表，不轮询、不直接读数据库。
  - 侧栏标题显示 `▼ Todo 已完成/总数`，支持点击折叠/展开；可按状态显示 `[ ]` 待处理、`[•]` 进行中、`[✓]` 已完成、`[-]` 已取消（删除线）。
  - 存在 `pending` / `in_progress` 任务时显示；全部完成或取消后按 `hideDelay` 延迟自动隐藏，期间出现新任务会立即恢复显示并展开。
  - 展开态使用普通纵向布局完整显示全部任务并自动换行，不做条数截断、没有插件专用滚动条；`autoHide`、`hideDelay`、`showProgress`、`collapsible` 均可配置。
- **Automation Sidebar（`packages/automation-sidebar`）**
  - 按当前会话/项目目录读取 OpenCode 原生 Automations，支持自动隐藏空列表、折叠区块、显示/隐藏已完成任务。
  - 侧栏行展示状态标记、任务名称、当前会话标记、下次触发相对时间/上次运行时间及上次结果；支持刷新、新建、查看详情、编辑、立即运行、暂停/恢复、删除。
  - 提供 `/automation-sidebar`（别名 `/auto-sidebar`）设置面板，可配置 `autoHide`、`collapsible`、`showDone`、界面语言（中文/English）、最大显示行数和确认删除开关；设置修改即时生效并持久化。
  - 支持 `at`、`every`、`cron` 触发器与 `prompt` / `shell` 动作，调用 OpenCode 2.6.7+ 的实验性 Automations API。
- **OMO Model Sync（`packages/omo-model-sync`）**
  - OpenCode 2.x 本地 server 插件（仅依赖 Node 内置模块与 `bun:sqlite`），把 OMO-Slim / CC Switch 写入的 `oh-my-opencode-slim.json` 作为唯一模型配置源。
  - 启动时同步一次，之后通过 `fs.watch` 监听配置变化并立即同步，不轮询、无 `setInterval` 空转。
  - 同步范围：原生 agent markdown 的 frontmatter `model:`（同步后 `agent.reload()`）、当前目录既有 session 的模型、OMO-Slim 侧栏状态 `tui-state.json`（`agentModels` / `agentVariants` / `sessionModels`）以及 `opencode.db` 中 OMO-Slim 的 session preset 快照。
  - 每次修改前自动备份原文件/数据库记录到 `<dataRoot>/omo-model-sync/backups/`；注册 `/omo-model-sync` 斜杠命令可手动强制同步。

### 单独启用/关闭插件

本仓库是**多个独立 OpenCode 插件包的 monorepo**，不是强制绑定在一起的单一插件。用户可以只把需要的包加入 `~/.config/opencode/cli.json`；删除对应条目即可完全停用该插件。

OpenCode 还支持原生禁用指令：在 `plugins` 数组中对应 package 条目**之后**添加 `"-<plugin-id>"`（后出现的指令生效）：

```json
{
  "plugins": [
    { "package": "/path/to/opencode-plugin-suite/packages/title-messages", "options": {} },
    { "package": "/path/to/opencode-plugin-suite/packages/cache-and-tps", "options": { "enabled": true } },
    "-title-messages"
  ]
}
```

上面的配置保留了标题插件的 package，但只禁用标题插件；删掉 `"-title-messages"` 即可重新启用。选择器支持精确 plugin id 或前缀通配（如 `"-local.sidebar.*"`）。

| 包 | Plugin id | 槽位/角色 |
|---|---|---|
| `skills-mcp` | `opencode-skills-mcp-tui` | `sidebar.content`（MCP + Skills 栏） |
| `context-progress` | `streetturtle.context-progress` | `sidebar.content`（置顶 Context 组件） |
| `title-messages` | `title-messages` | `before: sidebar.content`（固定标题 + 消息面板） |
| `cache-and-tps` | `opencode-cache-and-tps` | `prompt.footer.status` + `sidebar.content` |
| `smart-todo` | `local.sidebar.smart-todo` | `sidebar.content` |
| `automation-sidebar` | `local.sidebar.automation` | `sidebar.content` |
| `omo-model-sync` | `omo-model-sync` | server 插件，通过 `~/.config/opencode/plugins/omo-model-sync` 加载 |

`omo-model-sync` 是 server 插件而不是 TUI 槽位插件，停用它需要移除/改名 `~/.config/opencode/plugins/omo-model-sync`（或指向 `packages/omo-model-sync` 的软链），而不是 TUI 的 `plugins` 指令。

### npm 安装（单包套装）

推荐直接安装 npm 单包（同时提供 `./tui` 聚合 6 个 TUI 插件和 `.`/`./server` 的 `omo-model-sync` server 插件）：

```bash
opencode plugin add opencode-plugin-suite@latest
```

或在 `~/.config/opencode/cli.json` 的 `plugins` 中加入：

```json
{
  "package": "opencode-plugin-suite",
  "options": {
    "disabled": ["title-messages"],
    "plugins": {
      "local.sidebar.automation": { "locale": "zh" }
    }
  }
}
```

单包模式下用 `options.disabled` 按 plugin id 关闭单个 TUI 插件（如 `title-messages`、`local.sidebar.smart-todo`、`local.sidebar.automation`、`opencode-skills-mcp-tui`、`streetturtle.context-progress`、`opencode-cache-and-tps`），用 `options.plugins.<id>` 传单插件选项。多包本地路径安装仍可使用下文的 `"-<plugin-id>"` 原生禁用指令。

### 本地配置

在 `~/.config/opencode/cli.json` 中把 `package` 指向本仓库的包目录（请把 `/path/to/opencode-plugin-suite` 替换成你的实际克隆路径），例如：

```json
{
  "package": "/path/to/opencode-plugin-suite/packages/skills-mcp",
  "options": {}
}
```

`packages/omo-model-sync` 可以从 `~/.config/opencode/plugins/omo-model-sync` 软链到这个包目录。

### 开发

套件使用 Node.js 26+ 与 Bun 1.3+。

```bash
# 在定义了对应脚本的所有包中运行
npm run typecheck
npm run test
npm run build
```

也可以单独运行某个包，例如：

```bash
cd packages/title-messages && bun run typecheck && bun run test
cd packages/cache-and-tps && npm run typecheck && npm test && npm run build
```

### 从旧仓库迁移

旧仓库在 GitHub 上保留为归档状态，用于查阅历史和旧 issue，并附有指向本仓库的迁移说明；新的开发、发布和 issue 都在本仓库进行。

---

## English

With **opencode-plugin-suite**, a single plugin suite gives you unified TUI management for session history, context usage, MCP and Skills, plus real-time token speed, current-session tokens and cache hit rate. Pair it with **OMO-Slim** inside **PyCharm** and use PyCharm's MCP tools to save even more tokens.

The former one-plugin-one-repository projects are retired and archived. All plugins now live under `packages/` in this repository, sharing one release and issue-tracking home.

### Packages

| Package | Directory | Features | Former repository |
|---|---|---|---|
| `opencode-skills-mcp-tui` | `packages/skills-mcp` | MCP + Skills sidebar: loaded state, previews, token estimates, reconnect controls and management dialog | `VipCrazyMaster/opencode-skills-mcp-tui` |
| `@streetturtle/opencode-context-progress` | `packages/context-progress` | Context usage progress widget (derived from [`streetturtle/opencode-better-sidebar`](https://github.com/streetturtle/opencode-better-sidebar)) | `VipCrazyMaster/opencode-better-sidebar` |
| `opencode-title-messages` | `packages/title-messages` | Fixed title entry with message-count clock and inline searchable message history panel | — (first published with the suite) |
| `opencode-cache-and-tps` | `packages/cache-and-tps` | Bottom status bar + sidebar panel for cache hit rate, TTFT and TPS (fork lineage: [`doorlockdoor/opencode-cache-and-tps`](https://github.com/doorlockdoor/opencode-cache-and-tps) / [`Hotakus/opencode-visual-cache`](https://github.com/Hotakus/opencode-visual-cache)) | `VipCrazyMaster/opencode-cache-and-tps` |
| `opencode-smart-todo` | `packages/smart-todo` | Sidebar todo list with collapse, full expansion and auto-hide after all tasks finish | `VipCrazyMaster/opencode-smart-todo` |
| `opencode-automation-sidebar` | `packages/automation-sidebar` | Automations sidebar for viewing, managing and scheduling native Automations | `VipCrazyMaster/opencode-automation-sidebar` |
| `opencode-omo-model-sync` | `packages/omo-model-sync` | Server plugin syncing OMO-Slim / CC Switch agent models to agent markdown, sessions and session presets | `VipCrazyMaster/opencode-omo-model-sync` |

Each package keeps its own `package.json`, `exports`, build/test setup, `LICENSE` and upstream attribution.

### Featured plugin details

- **Smart Todo (`packages/smart-todo`)**
  - Reuses OpenCode's native `todowrite` data: reads the last successfully executed `todowrite` list before the session's revert boundary, with no polling or direct DB access.
  - The sidebar header shows `▼ Todo completed/total` and can be clicked to collapse/expand; statuses render as `[ ]` pending, `[•]` in progress, `[✓]` completed and `[-]` cancelled (strikethrough).
  - Shows while `pending` / `in_progress` tasks exist; after all tasks finish or are cancelled, auto-hides after `hideDelay` and immediately reappears expanded when new active work arrives.
  - Expanded mode renders every task with ordinary vertical wrapping, no row truncation and no plugin-specific scrollbar; `autoHide`, `hideDelay`, `showProgress` and `collapsible` are configurable.
- **Automation Sidebar (`packages/automation-sidebar`)**
  - Lists OpenCode native Automations for the current session/project directory, with auto-hide for empty lists, section collapse and optional display of completed tasks.
  - Rows show status badge, task name, current-session mark, relative next-run/last-run time and last outcome; actions include refresh, create, detail, edit, run now, pause/resume and delete.
  - `/automation-sidebar` (alias `/auto-sidebar`) opens the settings dialog for `autoHide`, `collapsible`, `showDone`, UI language (中文/English), max visible rows and delete confirmation; changes apply immediately and persist.
  - Supports `at`, `every` and `cron` triggers plus `prompt` / `shell` actions via the OpenCode 2.6.7+ experimental Automations API.
- **OMO Model Sync (`packages/omo-model-sync`)**
  - Local OpenCode 2.x server plugin (Node built-ins and `bun:sqlite` only) that treats OMO-Slim / CC Switch's `oh-my-opencode-slim.json` as the single model configuration source.
  - Syncs once at startup and then reacts to config changes through `fs.watch` immediately, with no polling or idle `setInterval`.
  - Sync targets: native agent markdown frontmatter `model:` (followed by `agent.reload()`), existing sessions in the current directory, OMO-Slim sidebar state `tui-state.json` (`agentModels` / `agentVariants` / `sessionModels`) and OMO-Slim session preset snapshots in `opencode.db`.
  - Backs up original files/DB records to `<dataRoot>/omo-model-sync/backups/` before modifying; provides `/omo-model-sync` slash command for a forced manual sync.

### Enable/disable individual plugins

This repository is a monorepo of independent OpenCode plugin packages, not one forced bundle. Add only the packages you want to `~/.config/opencode/cli.json`; removing an entry fully uninstalls that plugin.

OpenCode also supports native disable directives. Put a `"-<plugin-id>"` directive **after** the matching package entry (later directives win):

```json
{
  "plugins": [
    { "package": "/path/to/opencode-plugin-suite/packages/title-messages", "options": {} },
    { "package": "/path/to/opencode-plugin-suite/packages/cache-and-tps", "options": { "enabled": true } },
    "-title-messages"
  ]
}
```

This keeps the title package configured but disables only the title plugin; remove `"-title-messages"` to re-enable it. Selectors accept exact plugin ids or prefix wildcards such as `"-local.sidebar.*"`.

| Package | Plugin id | Slot / role |
|---|---|---|
| `skills-mcp` | `opencode-skills-mcp-tui` | `sidebar.content` (MCP + Skills bar) |
| `context-progress` | `streetturtle.context-progress` | `sidebar.content` (pinned Context widget) |
| `title-messages` | `title-messages` | `before: sidebar.content` (fixed title + message panel) |
| `cache-and-tps` | `opencode-cache-and-tps` | `prompt.footer.status` + `sidebar.content` |
| `smart-todo` | `local.sidebar.smart-todo` | `sidebar.content` |
| `automation-sidebar` | `local.sidebar.automation` | `sidebar.content` |
| `omo-model-sync` | `omo-model-sync` | server plugin loaded from `~/.config/opencode/plugins/omo-model-sync` |

`omo-model-sync` is a server plugin, not a TUI slot plugin. Disable it by removing/renaming `~/.config/opencode/plugins/omo-model-sync` (or the symlink to `packages/omo-model-sync`) instead of using a TUI `plugins` directive.

### npm installation (single-package suite)

Install the single npm package (it ships `./tui` aggregating the six TUI plugins and `.`/`./server` for the `omo-model-sync` server plugin):

```bash
opencode plugin add opencode-plugin-suite@latest
```

Or add it to `~/.config/opencode/cli.json`:

```json
{
  "package": "opencode-plugin-suite",
  "options": {
    "disabled": ["title-messages"],
    "plugins": {
      "local.sidebar.automation": { "locale": "zh" }
    }
  }
}
```

In single-package mode, disable individual TUI plugins by plugin id via `options.disabled` (`title-messages`, `local.sidebar.smart-todo`, `local.sidebar.automation`, `opencode-skills-mcp-tui`, `streetturtle.context-progress`, `opencode-cache-and-tps`), and pass per-plugin options under `options.plugins.<id>`. Multi-package local-path installs can still use the native `"-<plugin-id>"` directives below.

### Local OpenCode configuration

Point `package` entries in `~/.config/opencode/cli.json` at package directories in this repository (replace `/path/to/opencode-plugin-suite` with your actual clone path), for example:

```json
{
  "package": "/path/to/opencode-plugin-suite/packages/skills-mcp",
  "options": {}
}
```

For server plugin `packages/omo-model-sync`, link `~/.config/opencode/plugins/omo-model-sync` to this package directory.

### Development

Node.js 26+ and Bun 1.3+ are used across the suite.

```bash
# run a script in every package that defines it
npm run typecheck
npm run test
npm run build
```

Or run one package directly, e.g.:

```bash
cd packages/title-messages && bun run typecheck && bun run test
cd packages/cache-and-tps && npm run typecheck && npm test && npm run build
```

### Migration from old repositories

The former repositories remain archived on GitHub for history and old issue references, with a migration notice pointing here. New work, releases and issues belong in this repository.

---

## 致谢 / Credits

本项目参考、衍生或复用了以下作者与社区的开源工作，特此感谢：

- [OpenCode](https://opencode.ai) — TUI 插件 API、原生 `todowrite`/Automations/导航命令与宿主运行时。
- [streetturtle/opencode-better-sidebar](https://github.com/streetturtle/opencode-better-sidebar) — Context Progress 插件的来源与基础实现。
- [doorlockdoor/opencode-cache-and-tps](https://github.com/doorlockdoor/opencode-cache-and-tps) — Cache/TPS 底栏与侧栏插件所基于的 fork。
- [Hotakus/opencode-visual-cache](https://github.com/Hotakus/opencode-visual-cache) — Cache/TPS 插件的原始创意与上游实现。
- [aihaipeng/opencode-skills-tui](https://github.com/aihaipeng/opencode-skills-tui) — Skills 侧栏设计、预览对话框与 Token 估算逻辑的来源。
- oh-my-opencode-slim / CC Switch 维护者 — OMO-Slim 模型配置与侧栏状态集成所依赖的生态。
- 以及所有为 OpenCode 插件生态贡献代码、文档与反馈的开发者。

This project references, derives from or reuses work from the following authors and communities. Thank you:

- [OpenCode](https://opencode.ai) — TUI plugin API, native `todowrite`/Automations/navigation commands and host runtime.
- [streetturtle/opencode-better-sidebar](https://github.com/streetturtle/opencode-better-sidebar) — origin and base implementation of the Context Progress plugin.
- [doorlockdoor/opencode-cache-and-tps](https://github.com/doorlockdoor/opencode-cache-and-tps) — fork base for the Cache/TPS bottom bar and sidebar plugin.
- [Hotakus/opencode-visual-cache](https://github.com/Hotakus/opencode-visual-cache) — original idea and upstream implementation of the Cache/TPS plugin.
- [aihaipeng/opencode-skills-tui](https://github.com/aihaipeng/opencode-skills-tui) — origin of the Skills sidebar design, preview dialog and token-estimation logic.
- oh-my-opencode-slim / CC Switch maintainers — ecosystem behind OMO-Slim model config and sidebar-state integration.
- All developers contributing code, docs and feedback to the OpenCode plugin ecosystem.
