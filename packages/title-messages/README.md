# opencode-title-messages

OpenCode 2.x TUI 本地插件：在侧边栏显示当前会话标题与右侧秒表控制按钮（折叠时为 `N ◷`），点击后在标题下方**内联展开**消息历史下拉面板，可搜索并跳转到会话中的任意用户消息。

已在 OpenCode `v2.6.7` 验证。

## 功能

- **侧边栏标题行**
  - 通过 `before: "sidebar.content"` 放置：渲染在 `sidebar.content` 槽位边界之前，排在所有 `prepend` 声明与宿主原生内容之前，因此无论插件启用顺序如何都固定在侧边栏最顶部（无需调整 `cli.json` 顺序）。
  - 左侧与宿主原生标题对齐（无左内边距），右侧 `paddingRight={1}` 与原生标题区域右边界一致。
  - 标题粗体、单行截断（flexGrow、minWidth 0），缺失时回退为 `Session`。
  - 右侧**仅一个秒表控制按钮**（id `title-messages.clock`）：折叠时显示 `N ◷`（数量文本在左、秒表图标在最右，例如 `24 ◷`、`0 ◷`）。展开时数量文本节点（id `title-messages.clock-count`）**保持挂载**并显式保持与当前计数等宽的响应式列宽（如 `9` 占一列、`10` 占两列），文本替换为等宽 ASCII 空格占位而不绘制数字字形（终端/宿主提高最小文字对比度时也不会露出残留数字）；只有图标内层盒（id `title-messages.clock-icon`）淡入 `background.raised.max` 底色并在展开时显示 `◷`，面板头部另行显示 `N messages`（如 `24 messages`）作为可见计数来源。占位切换按 eased 显示进度 `progress >= 0.5`（而非时间过半）判定：在 220ms 行程中，展开约 45ms 后切换为空白，折叠约 175ms 后恢复 `N ◷`。折叠态（包括悬停）没有任何背景填充，数字可见时悬停只改变前景色。
  - 图标使用 Menlo 原生单格字符 `◷`（U+25F7，1 格槽位，`HISTORY_ICON_SLOT_WIDTH = 1`），不再依赖 STIXTwoMath 字体回退；运行时把槽位右缘对齐到 MCP/SKILL 设置齿轮所在列（找不到齿轮时回退默认对齐）。图标始终是控制按钮最右元素，折叠/展开/动画过程中位置与右边缘不变；点击时通过 ease-out-back 驱动短暂亮度/底色辉光并回落（仅颜色变化、不移动图标）。
  - 标题行保持高度 1；时钟按钮是普通 flex 行内按钮（`flexShrink={0}`、`height={1}`，左侧留白 1 格，右侧内边距动态对齐：重定位成功后为 `clockRightInset()` 以对齐设置齿轮列右缘，未重定位时回退为 1），位于标题右侧且右边界与原生标题区域对齐。标题使用 flexGrow/单行截断，较宽的计数标签下也不会与按钮重叠。计数前景色默认 `text.muted`，可见数字时悬停切换为 `text.base`；展开态由空白占位隐藏数字，不依赖前景色。
  - 展开/折叠进度 `p` 为 0→1→0、时长 220ms（ease-out cubic）；快速连续点击会从当前进度反向，不重置到 0/1，且单一计时器在完成后停止。点击时钟按钮或标题行任意位置切换下方内联面板（时钟按钮复用 `leftClick` 阻止冒泡，不会双重切换）。
  - **默认折叠**，不展开内联列表；无磁盘持久化。
- **运行时接管原生标题位（v2.6.7 兼容）**
  - OpenCode `v2.6.7` 没有 `sidebar_title` 插槽，本插件在运行时从 `title-messages.entry` 节点向上找到宿主侧边栏 `scrollbox`，再取其 `parent`（外层侧边栏 box）中排在 `scrollbox` 之前的原生标题包装 box（`preceding[0]`）。保留该包装 box 可见，只隐藏它原有的原生标题子节点，然后把 `#title-messages.entry` 重新挂载进该包装 box，使标题行固定在滚动区域上方、不随侧栏滚动滚走（Context 等相邻插件的 sticky 行为自然位于固定标题下方）。
  - 展开后的面板容器（`title-messages.panel-reveal`）与标题行一起重定位进同一固定原生标题包装区，固定在标题下方、不随侧栏内容滚动；重定位是原子的（面板容器未就绪时先恢复标题重定位并在下一帧重试）。位于标题行原位置的 Slot 根节点（`title-messages.panel-root`）仅在未重定位时作为回退容器并保持可见，重定位成功后隐藏（`visible={!entryRelocated()}`）以避免留下空白间隙；面板仍在顶部按 eased 进度裁切自然高度动画展开/收起。面板位置相对原生标题右边缘做 `paddingRight` 对齐调整。
  - 挂载后立即尝试并在下一帧重试；布局不匹配时安全 no-op。清理/卸载/热重载时先把 entry 移回原父节点，再恢复原生标题子节点 `visible = true`（若节点仍存活）。
  - 同时仅隐藏宿主外层 `scrollbox` 的**视觉**滚动条指示器（`verticalScrollBar.visible = false`），滚轮/键盘滚动仍由宿主正常处理；面板折叠完成后若外层侧栏滚动位置大于 0 会 `scrollTo(0)` 复位。插件禁用/组件卸载时恢复滚动条为自动显示（若节点仍存活）。

- **内联消息面板（非弹窗、无 modal dialog）**
  - 仅在展开时渲染在标题行下方；不使用 `ctx.ui.dialog.*`，也不清除 renderer selection。展开时立即挂载，并通过单一 `overflow="hidden"` 容器按测量到的自然高度与 eased 进度裁切展开；关闭时保持挂载至 220ms 反向动画结束后再卸载。面板标题 `Session Messages` 与 `N messages` 的颜色从背景色淡入到正常的 `text.base` / `text.muted`。
  - 关闭开始时（不等待卸载）立即禁用面板 keymap（`enabled` 跟随真实 `open` 信号）并 blur 搜索框、恢复之前的焦点，避免退出动画期间仍捕获输入。
  - 头部：左侧 `Session Messages`，右侧 `N messages`（全量用户消息总数，不受搜索影响）。
  - 紧凑单线边框搜索框，占位符 `Search messages...`，宽度 100%；大小写不敏感过滤，输入变化后选择重置到顶部（默认选中第 0 行，即最新消息）。
  - 列表按时间**从新到旧**展示全部用户消息；按本地日期分组：`Today` / `Yesterday` / `YYYY-MM-DD`。
  - 每行：编号（按完整历史从旧到新 `1..N`，最新消息为 `N`）、单行截断摘要、`HH:mm` 时间。
  - 选中行使用主题选择色；鼠标悬停选行，左键点击选行并跳转。
  - 内层 `scrollbox` 高度上限为 `10` 行（`PANEL_LIST_MAX_ROWS`，`flexShrink={0}`、隐藏滚动条、`focusable={false}`、阻止滚轮冒泡到外层侧栏）；头部、搜索框和底部提示始终可见。
  - 选择变化后通过 `CliRenderEvents.FRAME` + `scrollChildIntoView`（首行用 `scrollTo(0)` 保留日期头）自动滚动保持选中行可见。
  - 底部提示：`↑↓ Select   ↵ Jump   Esc Close`。
  - 状态：加载中 `Loading session history…`；空状态 `No messages`；搜索无结果 `No matching messages`。
- **键盘与焦点**
  - 面板注册 `mode: "global"`、`priority: 10` 的 keymap layer，`target` 指向搜索输入框且 `enabled: () => open`，只在搜索框获得焦点时生效，不会劫持 prompt 输入。无普通字母绑定。
  - 绑定：`escape`（关闭）、`up,ctrl+p` / `down,ctrl+n`（上下移动）、`home` / `end`、`pageup` / `pagedown`、`return`（跳转）。无默认快捷键。
  - 展开时记录 `ctx.renderer.currentFocusedRenderable`，渲染后通过 `ref` + `queueMicrotask` 聚焦搜索框；关闭时立即 blur 搜索框，并在 1ms 后若原焦点仍存活且无其他焦点则恢复。
  - 搜索框外层注册 mouse-down：聚焦搜索框并阻止事件冒泡到侧栏/宿主处理器，不调用 `preventDefault` 以保留输入框自身的光标定位行为。
- **跳转**
  - `Enter` 或鼠标点击行调用 `jumpToMessage` 并**保持面板展开**（便于对照列表继续浏览）；`Esc` 或再次点击时钟按钮关闭面板。
  - 由于宿主导航可能抢走焦点，跳转完成后若面板仍展开会异步把焦点交还 `title-messages.search`（microtask + 一次 `setTimeout(0)` 兜底，不循环），并调用运行时 `selectAll()` 选中旧查询，便于直接输入替换查询。
  - 目标尚未进入宿主缓存时，先通过运行时 `context.data.session.message.loadMore(sessionID, { all: true })` 加载历史，再借用宿主内置导航命令 `session.messages_last_user` 与 `session.message.user.previous` 精确定位；失败时以 warning toast 提示，不抛出未捕获异常。
- **命令**
  - 命令面板：`Session Messages`（命令 id `title-messages.open`）。
  - 斜杠命令：`/session-messages`。
  - 对当前会话路由切换内联面板开/合；非会话路由执行命令时仅提示 `Open a session to view its messages`。
  - 不注册默认快捷键，避免与宿主或其他插件冲突；可在 OpenCode keybind 配置中按命令 id 自行绑定。
  - 切换会话时关闭面板并丢弃查询/选择状态（面板重挂载后重置为默认折叠、空查询、顶部选择）。
- **数据来源**
  - 完整历史直接向服务端分页拉取：第一页 `{ sessionID, limit: 200, order: "desc", type: "user" }`；后续页仅发送 `{ sessionID, limit: 200, cursor }`（不组合 `order`/`type`，避免被服务端拒绝）。旧宿主不支持 `type` 时自动回退为无 `type` 请求并在本地过滤。
  - 通过 `context.data.listen` 监听 `session.*` 事件，与宿主本地消息缓存实时合并；`session.revert.*` 或本地用户消息数量下降时重新拉取全量历史；切换会话会中止旧请求并重置/重拉，无轮询。

## 安装（本地插件目录）

插件以源码形式直接加载，运行时依赖（`solid-js`、`@opentui/core`、`@opentui/solid/jsx-runtime`、`@opencode/plugin/tui`）由 OpenCode 宿主提供，无需构建。开发/类型检查/测试依赖可用 `bun install` 安装。

编辑 `~/.config/opencode/cli.json`，在 `plugins` 数组末尾加入你的实际绝对路径（保留已有条目）：

```json
{
  "plugins": [
    {
      "package": "/Users/you/dev/opencode-title-messages"
    }
  ]
}
```

保存后 OpenCode 会热重载；若侧边栏未刷新，重启 OpenCode TUI 即可。刷新或禁用插件时会自动恢复宿主原生标题。

## 键位与操作

| 操作 | 说明 |
| --- | --- |
| 点击秒表按钮 `N ◷` / `◷` 或标题行 | 展开/折叠标题下方的内联消息面板 |
| `/session-messages` 或命令面板 `Session Messages` | 切换当前会话的内联面板 |
| 搜索框输入 | 大小写不敏感过滤；字母按键始终交给搜索框 |
| `↑` / `↓`（也支持 `Ctrl+P` / `Ctrl+N`） | 上/下移动选择 |
| `PageUp` / `PageDown` | 翻页移动 10 行 |
| `Home` / `End` | 跳到首行（最新）/ 末行（最旧） |
| `Enter` | 跳转到选中消息（面板保持展开，搜索框保持焦点） |
| `Esc` | 关闭面板并恢复之前的焦点 |
| 鼠标移动 / 左键点击行 | 选中 / 选中并跳转（面板保持展开） |

## 已知限制

- OpenCode `v2.6.7` 的公开 TUI 插件插槽没有 `sidebar_title`；本插件依赖宿主侧边栏固定布局（外层 box 的直接子节点为 `[标题包装 box, scrollbox, footer box]`）在运行时隐藏原生标题。若未来宿主布局变化，隐藏逻辑会安全 no-op，此时原生标题与插件标题行会同时出现，等待适配即可。插件卸载时会恢复原生标题。
- 插件标题行通过 `before: "sidebar.content"` 渲染在宿主 `sidebar.content` 槽位边界之前（仍位于宿主原生标题包装 box 之后的内容区顶部），在宿主布局变化导致原生标题隐藏失效的版本中会与原生标题同时出现，而不会自动替换原生标题。
- 跳转依赖宿主导航命令 `session.messages_last_user` / `session.message.user.previous` 以及 `context.data.session.message.loadMore({ all: true })` 运行时能力。宿主版本过旧或命令不可用时，会回退为 warning toast 提示，无法定位到目标消息。
- 纯附件/空文本用户消息无法被宿主导航锚定；点击这类消息时会定位到它之前最近的可导航消息，若不存在可导航落点则提示 `This message has no text to anchor to`。
- `Today` / `Yesterday` 相对面板展开时刻的本地时间计算；面板长时间跨零点停留不会自动刷新日期分组标签。
- 面板内层列表高度上限为 10 行；窗口很矮时仍由宿主侧边栏滚动容器接管。

## 开发与验证

```bash
bun install
bun run typecheck
bun test --conditions=browser --preload @opentui/solid/preload
```

## 许可

MIT
