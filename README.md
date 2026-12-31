# opencode-plugin-suite

Monorepo of OpenCode 2.x plugins maintained by [VipCrazyMaster](https://github.com/VipCrazyMaster).
The former one-plugin-one-repository projects are retired and archived; each package now lives in `packages/` here.

## Packages

| Package | Directory | Description | Former repository |
|---|---|---|---|
| `opencode-skills-mcp-tui` | `packages/skills-mcp` | MCP + Skills sidebar: loaded state, previews, token estimates, reconnect controls | `VipCrazyMaster/opencode-skills-mcp-tui` |
| `@streetturtle/opencode-context-progress` | `packages/context-progress` | Context usage progress widget (derived from [`streetturtle/opencode-better-sidebar`](https://github.com/streetturtle/opencode-better-sidebar)) | `VipCrazyMaster/opencode-better-sidebar` |
| `opencode-title-messages` | `packages/title-messages` | Fixed sidebar title entry with message-count stopwatch control and inline searchable message history panel | — (newly published here) |
| `opencode-cache-and-tps` | `packages/cache-and-tps` | Bottom status bar + sidebar panel for cache hit rate, TTFT, TPS (fork lineage: [`doorlockdoor/opencode-cache-and-tps`](https://github.com/doorlockdoor/opencode-cache-and-tps) / [`Hotakus/opencode-visual-cache`](https://github.com/Hotakus/opencode-visual-cache)) | `VipCrazyMaster/opencode-cache-and-tps` |
| `opencode-smart-todo` | `packages/smart-todo` | Sidebar todo list with collapse, full expansion and auto-hide | `VipCrazyMaster/opencode-smart-todo` |
| `opencode-automation-sidebar` | `packages/automation-sidebar` | Automations sidebar for viewing, managing and scheduling native Automations | `VipCrazyMaster/opencode-automation-sidebar` |
| `opencode-omo-model-sync` | `packages/omo-model-sync` | Server plugin syncing OMO-Slim / CC Switch agent models to agent markdown, sessions and session presets | `VipCrazyMaster/opencode-omo-model-sync` |

Each package keeps its own `package.json`, `exports`, build/test setup and `LICENSE` / upstream attribution.


## Enable / disable individual plugins

This repository is a monorepo of independent OpenCode plugin packages, not a single merged plugin. Users can add only the packages they want to `~/.config/opencode/cli.json`; removing an entry fully uninstalls that plugin.

OpenCode also supports native disable directives in the `plugins` array. Put a `"-<plugin-id>"` directive **after** the package entry it should disable (a later directive wins during reconciliation):

```json
{
  "plugins": [
    { "package": "/Users/crazymaster/dev/opencode-plugin-suite/packages/title-messages", "options": {} },
    { "package": "/Users/crazymaster/dev/opencode-plugin-suite/packages/cache-and-tps", "options": { "enabled": true } },
    "-title-messages"
  ]
}
```

The example keeps the title package configured but disables only the title plugin; removing the `"-title-messages"` line re-enables it without re-adding the package entry. Selectors can be exact plugin ids or a prefix wildcard such as `"-local.sidebar.*"`.

| Package | Plugin id | Slot / role |
|---|---|---|
| `skills-mcp` | `opencode-skills-mcp-tui` | `sidebar.content` (MCP + Skills bar) |
| `context-progress` | `streetturtle.context-progress` | `sidebar.content` (pinned Context widget) |
| `title-messages` | `title-messages` | `before: sidebar.content` (fixed title + message panel) |
| `cache-and-tps` | `opencode-cache-and-tps` | `prompt.footer.status` + `sidebar.content` |
| `smart-todo` | `local.sidebar.smart-todo` | `sidebar.content` |
| `automation-sidebar` | `local.sidebar.automation` | `sidebar.content` |
| `omo-model-sync` | `omo-model-sync` | server plugin, loaded from `~/.config/opencode/plugins/omo-model-sync` |

`omo-model-sync` is a server plugin rather than a TUI slot plugin; disable it by removing/renaming its `~/.config/opencode/plugins/omo-model-sync` entry (or the symlink to `packages/omo-model-sync`) instead of using a TUI `plugins` directive.

If an all-in-one single-entry launcher is desired later, a suite aggregator can be added that reads an `options.disabled` list; keeping separate packages is preferred for OpenCode-native per-plugin enable/disable semantics.

## Local OpenCode configuration

Point `~/.config/opencode/cli.json` package entries at the package directories in this repository, for example:

```json
{
  "package": "/Users/crazymaster/dev/opencode-plugin-suite/packages/skills-mcp",
  "options": {}
}
```

For `packages/omo-model-sync`, the OpenCode server plugin can be linked from `~/.config/opencode/plugins/omo-model-sync` to this package directory.

## Development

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

## Migration from old repositories

The former repositories remain archived on GitHub for history and issue references, with a migration notice pointing to this repository. New work, releases and issues belong here.
