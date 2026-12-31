/** @jsxImportSource @opentui/solid */
import { Plugin } from "@opencode/plugin/tui"
import { createSignal } from "solid-js"
import { MessagesTitleEntry } from "./src/sidebar"

export default Plugin.define({
  id: "title-messages",
  setup(context) {
    // Inline panel open state: default collapsed, not persisted.
    const [open, setOpen] = createSignal(false)
    const toggle = () => setOpen((value) => !value)
    const close = () => setOpen(false)

    // Palette + slash command only; no default keybind to avoid conflicts with host bindings.
    context.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: "title-messages.open",
          title: "Session Messages",
          description: "Toggle the current session's message history",
          group: "Session",
          palette: true,
          slash: { name: "session-messages" },
          run: () => {
            const route = context.ui.router.current()
            if (route.type !== "session") {
              context.ui.toast.show({ message: "Open a session to view its messages" })
              return
            }
            toggle()
          },
        },
      ],
    }))

    // `before` renders outside the slot boundary but before all prepend claims and host
    // children, pinning the title row to the top of the sidebar regardless of enable order.
    const removeSlot = context.ui.slot({
      before: "sidebar.content",
      render: (input) => (
        <MessagesTitleEntry
          context={context}
          sessionID={input.sessionID}
          open={open}
          toggle={toggle}
          onClose={close}
        />
      ),
    })

    let cleanedUp = false
    return () => {
      if (cleanedUp) return
      cleanedUp = true
      close()
      if (typeof removeSlot === "function") removeSlot()
    }
  },
})
