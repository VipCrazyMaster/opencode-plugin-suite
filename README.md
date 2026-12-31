# opencode-plugin-suite

**OpenCode 2.x 插件套装 / OpenCode 2.x plugin suite** — maintained by [VipCrazyMaster](https://github.com/VipCrazyMaster).

[中文](#中文说明) · [English](#english)

---

## 中文说明

使用 OpenCode 时，你只需要安装 **opencode-plugin-suite** 套装，就能一站式满足你在 TUI 中对历史会话、上下文占用、MCP 与 Skills 的统筹管理，以及实时 Token 速度、当前会话 Tokens 和缓存命中率等需求。建议搭配 **OMO-Slim** 在 **PyCharm** 中使用，借助 PyCharm 的 MCP 工具进一步节省 Token。

旧版的单插件仓库已停止维护并归档；现在所有插件统一放在本仓库的 `packages/` 目录下，共享同一个发布与问题追踪入口。当前套件统一版本为 **v2.0.0**。

### 界面预览

<p align="center">
  <a href="assets/bottom-bar-cache-tps.jpg"><img src="assets/bottom-bar-cache-tps.jpg" width="100%" alt="底栏：缓存命中率、当前会话 Tokens、首 Token 耗时与实时 Token 速度"></a>
</p>

<table align="center">
<tr>
<td valign="top" width="55%">
  <a href="assets/sidebar-overview.png"><img src="assets/sidebar-overview.png" width="100%" alt="侧栏总览：固定标题、Context 进度、MCP/SKILL 栏与技能列表"></a><br/>
  <sub><b>侧栏总览 / Sidebar overview</b> — 固定标题与消息入口、Context 进度、MCP/SKILL 栏、技能列表。</sub>
  <br/><br/>
  <a href="assets/skills-manager.png"><img src="assets/skills-manager.png" width="100%" alt="Skills 管理器：MCP / Skill / Filter / Settings"></a><br/>
  <sub><b>Skills 管理器 / Skills manager</b> — MCP、Skill、Filter、Settings 分页管理。</sub>
</td>
<td valign="top" width="45%">
  <a href="assets/session-messages.png"><img src="assets/session-messages.png" width="100%" alt="Session Messages：可搜索的历史消息内联面板与跳转"></a><br/>
  <sub><b>Session Messages 历史面板</b> — 按日期分组、编号、搜索过滤、键盘/鼠标选择并跳转到任意用户消息。</sub>
</td>
</tr>
</table>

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

### 单独启用/关闭插件

本仓库是**多个独立 OpenCode 插件包的 monorepo**，不是强制绑定在一起的单一插件。用户可以只把需要的包加入 `~/.config/opencode/cli.json`；删除对应条目即可完全停用该插件。

OpenCode 还支持原生禁用指令：在 `plugins` 数组中对应 package 条目**之后**添加 `"-<plugin-id>"`（后出现的指令生效）：

```json
{
  "plugins": [
    { "package": "/Users/crazymaster/dev/opencode-plugin-suite/packages/title-messages", "options": {} },
    { "package": "/Users/crazymaster/dev/opencode-plugin-suite/packages/cache-and-tps", "options": { "enabled": true } },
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

### 本地配置

在 `~/.config/opencode/cli.json` 中把 `package` 指向本仓库的包目录，例如：

```json
{
  "package": "/Users/crazymaster/dev/opencode-plugin-suite/packages/skills-mcp",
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

The former one-plugin-one-repository projects are retired and archived. All plugins now live under `packages/` in this repository, sharing one release and issue-tracking home. The current unified suite version is **v2.0.0**.

### Screenshots

<p align="center">
  <a href="assets/bottom-bar-cache-tps.jpg"><img src="assets/bottom-bar-cache-tps.jpg" width="100%" alt="Bottom bar: cache hit rate, session tokens, TTFT and live token speed"></a>
</p>

<table align="center">
<tr>
<td valign="top" width="55%">
  <a href="assets/sidebar-overview.png"><img src="assets/sidebar-overview.png" width="100%" alt="Sidebar overview: fixed title, Context usage, MCP/SKILL bar and skills list"></a><br/>
  <sub><b>Sidebar overview</b> — fixed title/message entry, Context progress, MCP/SKILL bar and skills list.</sub>
  <br/><br/>
  <a href="assets/skills-manager.png"><img src="assets/skills-manager.png" width="100%" alt="Skills manager: MCP / Skill / Filter / Settings"></a><br/>
  <sub><b>Skills manager</b> — MCP, Skill, Filter and Settings pages.</sub>
</td>
<td valign="top" width="45%">
  <a href="assets/session-messages.png"><img src="assets/session-messages.png" width="100%" alt="Session Messages: searchable inline message history with jump"></a><br/>
  <sub><b>Session Messages</b> — date groups, numbering, search filtering, keyboard/mouse selection and jump to any user message.</sub>
</td>
</tr>
</table>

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

### Enable/disable individual plugins

This repository is a monorepo of independent OpenCode plugin packages, not one forced bundle. Add only the packages you want to `~/.config/opencode/cli.json`; removing an entry fully uninstalls that plugin.

OpenCode also supports native disable directives. Put a `"-<plugin-id>"` directive **after** the matching package entry (later directives win):

```json
{
  "plugins": [
    { "package": "/Users/crazymaster/dev/opencode-plugin-suite/packages/title-messages", "options": {} },
    { "package": "/Users/crazymaster/dev/opencode-plugin-suite/packages/cache-and-tps", "options": { "enabled": true } },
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

### Local OpenCode configuration

Point `package` entries in `~/.config/opencode/cli.json` at package directories in this repository, for example:

```json
{
  "package": "/Users/crazymaster/dev/opencode-plugin-suite/packages/skills-mcp",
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
