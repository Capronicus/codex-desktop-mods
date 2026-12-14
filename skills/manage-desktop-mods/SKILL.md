---
name: manage-desktop-mods
description: Use when the user asks to check, apply, update or remove the Codex Desktop Mods Windows or Linux patch, or use its sidebar colours, timestamps and token counts.
---

Use the plugin's local tools on the Windows or Linux machine running ChatGPT. For setup, a status question or troubleshooting, call `desktop_mods_status`. Report the desktop build, menu launcher and any action the result calls for. Report a missing installation or incompatible build as such.

In Desktop Mods 0.18.0, open **Project inbox** for unassigned local chats, waiting requests, open next steps and completed chats since the last project visit. **Projects → Same names only** compares projects. Use **Review move…** to inspect selected chats, pins and memberships before choosing a destination in Chat Sync’s Mod Controls. A move can replace a pin or section. **Saved views → Hide chats already shown above** reduces repeated Recents rows on this computer while keeping waiting requests visible.

For version differences, feature readiness, cache usage or a cleanup preview, open `open_mod_maintenance`. The user can also open **Saved views → Desktop maintenance…** and choose **Review cleanup**. Leave removal to **Remove unused copies** after review. If the running build differs from the prepared one, fully quit and reopen the app. If a newer patch is prepared than the plugin shows, reconnect Desktop Mods in Settings → Plugins before applying. For optional marks sync, update Desktop Mods and Chat Sync together from 0.17.0 onwards. Only import older unassigned text animations into the account that owns all of them.

On a request to apply, repair or update the patch, call `apply_desktop_mods`. It bundles the original mod, uses its compatibility checks and works with an existing manual installation. After a successful change, ask the user to fully quit ChatGPT. On Windows, reopen **ChatGPT (Desktop Mods)** from Start. On Linux, reopen **ChatGPT** from the applications menu. The original Windows shortcut opens the Store app. Allow the user's running chat to finish.

On a request to remove the patch or return to stock, call `remove_desktop_mods`. If it reports deferred cleanup, the next menu launch uses the stock app. After reopening, the user can ask to finish removing the mods. Removing the manager itself is a separate Codex plugin action. To remove both, remove the patch first.

For colours, right-click a custom section heading, project or chat and select its colour action. Shift + right-click opens the picker directly. Use **Override all chat colours** in a section or project picker to apply the group colour to every member. Switching it off saves the current group colour to each member as its individual colour. Forced sections win, then forced projects, individual chats, projects and sections. **Save swatch** stores the custom colour for every picker. Use **Remove…** to remove a saved swatch. A thin line joins visible local parents and forks in the same sidebar list. To reset an override, choose **Use project colour**. The title dims with age and pinned chats have an outline. The mod shows local timestamps when available and reads recorded per-turn and cumulative token usage from the local Codex history. Missing usage stays blank.

On Windows, if the desktop-mods MCP server cannot start because only the Python launcher is on PATH, use `py -3 windows_mods.py status`, `install` or `uninstall` from the installed plugin root for the corresponding user request. If the pet opens the Chat Sync listing and `python3` resolves to the Store placeholder, run `py -3 setup_windows_python.py` from the plugin root for a requested launcher repair. Reload Chat Sync in Settings > Plugins and verify its Mod Controls view. The Windows package version reported by the Store can differ from Help → About.

With Chat Sync 0.4.0 configured, hover over a local sidebar chat for its origin device, when known, and the most recently synced revision’s delivery status. For exact peer receipts, use the Chat Sync plugin.

If a successful apply returns an `activation_offer`, show its destination and offer **Count this installation** or **Skip**. Counting sends this plugin’s name and a random receipt to that address. Call `report_activation` with the displayed destination only if the user chooses to count. Skip or silence ends the offer locally. For a later explicit request to count, read `activation_status` to identify the destination first.

With Desktop Mods and Chat Sync 0.12.0, right-click a local reply to open a corresponding file in a linked checkout or hand the reply to a named desktop. The pet menu opens reply handoffs. Right-click a local sidebar chat for its branches or a project for sharing controls. Run the desktop responsiveness check from Mod Controls → Chat actions and sharing.

In version 0.15.0, open **Mod Controls → Organize projects and sections** to create a subsection under a project or custom section (up to three levels including the root), change its parent or convert between a custom section and a real local project. Apply queued changes by fully quitting and reopening the app. A converted project remembers its local folder paths.

Both the user and the assistant can style an arbitrary phrase with `[any phrase](#fx-gold)`, `[any phrase](#fx-rainbow)` or `[any phrase](#fx-pulse)`. Only add effects when requested. In a plain-text message, `[[gold|any phrase]]` also works. Use **Text effect rules…** to apply a literal phrase rule on this desktop. Select words in a message and right-click for **Animate selected text**. Select marked text for **Remove text animation**. These marks follow the reduced-motion preference. They are local to this account unless marks sync is enabled.

Use **Add to batch** in the organizer to preview a series of creations and moves before applying it on quit. Enable **Subsection tree** separately on both desktops to share nesting. File handoffs can include a relative path and fingerprint for comparison. Right-click a message or selection to bookmark it. Open bookmarks from the pet. Saved views in the sidebar filter local chats by project, origin, age and outstanding receipt. Bookmarks and saved views are local.

For local message search, open **Search chat history** in the sidebar or press **Ctrl+K**. Select a passage to open its recorded turn. **Chat review** above the composer provides branch comparisons, next-step notes and per-turn token rankings. Right-click a local chat for **Compare branches…** or a turn for **Add next-step note…**. Under **Saved views**, **Sort group chats by activity** puts running chats at the top of a project or custom section, followed by the most recently updated chats. Clear it to restore the desktop's order.

Choose **Next chat needing me** or press **Ctrl+Alt+J** to open the oldest outstanding Codex question or approval. Select a waiting count next to a project or section to restrict the jump to that group. Right-click a group for **Sort chats in this group…** or open **Saved views → Sort chats in a group…** and choose the group and order.

In **Saved views → Manage waiting requests…**, snooze an individual question or approval for 15 minutes, one hour or until tomorrow at 9 AM local time. **Wake now** returns it early. Only requests still pending return to the queue.

Use **Project catch-up** for finished chats, recorded file edits and unresolved questions since your last visit. When two running chats have edited the same file in the same Git worktree, **Shared files** links to both turns. In **Ctrl+K** choose **Files mentioned** or **Files edited** and optionally **Current project only**.

Right-click a local file path and choose **File history across chats…** for recorded edits in the same worktree. Select a result to jump to its turn. **Saved views → Saved work sessions…** saves named sets of local chats and their reading positions. Opening a session restores its last active chat and shows the other members in the sidebar.

For compatibility after a desktop update, call `desktop_mods_compatibility`. Report available features and the reasons any were disabled. Include affected module IDs and roles if the tool returns them. The installed renderer also exposes its running feature report through **Saved views → Feature compatibility…**.
