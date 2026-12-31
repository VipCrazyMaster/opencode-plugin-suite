// Single-package TUI aggregator for opencode-plugin-suite.
// Host loads this default export via package exports["./tui"].
// Per-plugin options: options.plugins[pluginId]; disable plugins via options.disabled.
import skills from "./packages/skills-mcp/dist/tui.js"
import contextProgress from "./packages/context-progress/dist/tui.tsx"
import titleMessages from "./packages/title-messages/tui.tsx"
import cacheAndTps from "./packages/cache-and-tps/tui.js"
import smartTodo from "./packages/smart-todo/tui.tsx"
import automationSidebar from "./packages/automation-sidebar/dist/tui.tsx"

const PLUGINS = [skills, contextProgress, titleMessages, cacheAndTps, smartTodo, automationSidebar]

export default {
  id: "opencode-plugin-suite",
  async setup(context) {
    const options = context && typeof context.options === "object" && context.options ? context.options : {}
    const disabled = new Set(Array.isArray(options.disabled) ? options.disabled : [])
    const perPlugin = options.plugins && typeof options.plugins === "object" ? options.plugins : {}
    const cleanups = []
    for (const plugin of PLUGINS) {
      if (!plugin || typeof plugin.setup !== "function") continue
      const id = typeof plugin.id === "string" ? plugin.id : "unknown"
      if (disabled.has(id) || disabled.has("*")) continue
      const pluginOptions =
        perPlugin[id] && typeof perPlugin[id] === "object" && !Array.isArray(perPlugin[id]) ? perPlugin[id] : {}
      const subContext = new Proxy(context, {
        get(target, prop) {
          if (prop === "options") return pluginOptions
          return Reflect.get(target, prop, target)
        },
      })
      try {
        const cleanup = await plugin.setup(subContext)
        if (typeof cleanup === "function") cleanups.push(cleanup)
      } catch (error) {
        try {
          context.ui?.toast?.show?.({
            message: `opencode-plugin-suite: ${id} failed to start: ${error instanceof Error ? error.message : String(error)}`,
            variant: "warning",
          })
        } catch {
          // A broken toast sink must not prevent the remaining plugins from starting.
        }
      }
    }
    return async () => {
      for (const cleanup of cleanups.reverse()) {
        try {
          await cleanup()
        } catch {
          // Best-effort cleanup of the other plugins.
        }
      }
    }
  },
}
