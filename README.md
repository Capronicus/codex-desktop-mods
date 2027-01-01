# Codex Desktop Mods

<!-- activation-badges -->
<!-- /activation-badges -->

All three plugins support optional **reported activations**. After a successful first use with a configured counter, you can choose **Count this installation** or **Skip**. Counting sends the plugin name and a random receipt to the address shown. Each profile counts once per plugin at that address. The marketplace ships ready to self-host. [Counter setup and privacy](counter/README.md)

Unofficial mods for the Windows and Linux ChatGPT desktop apps with Codex. They colour sidebar titles, add timestamps and token counts, and give wide chats more room with a dock for your selected pet.

The Windows patch includes renderer checks for the x64 Microsoft Store package `OpenAI.Codex 26.1218.14179.0` and supports the earlier `26.1117.4957.0` and `26.1103.4239.0` packages. Tested with Linux desktop builds `26.1027.51404`, `26.1029.61003`, `26.1103.31037`, `26.1103.32239`, `26.1103.60933`, `26.1117.41037`, `26.1120.50957`, `26.1201.41126`, `26.1209.41427`, `26.1215.41732`, `26.1215.61830` and `26.1218.102019` installed at `/usr/lib/chatgpt`. The visual mods install together. For chat history across computers, install **Codex Chat Sync** separately from the same marketplace.

## Organising chats in 0.18.0

Open **Project inbox** in the sidebar. It uses the local chat catalogue and leaves your saved views and project visit times unchanged.

- **Unassigned** shows local chats without a project. A matching checkout folder can identify the project when the desktop has no explicit assignment. An explicit projectless choice wins over a folder match.
- **Needs my input** shows current requests, including those outside the visible sidebar. Snoozed requests return when they wake up.
- **Open next steps** shows the newest unfinished note for each chat. Jump to the turn or open the other steps in Chat review.
- **Finished since last visit** checks the latest recorded turn for chats updated since each project’s previous visit. It skips active and waiting chats. The view needs a recorded visit and local history. Use **Refresh** to check again.
- **Projects → Same names only** compares names without regard to case. Expand a project to see its local chats, folder, device of origin, cloud backing, pins and sections where available. Local chat counts exclude archived chats and subagents. Projects with matching names remain separate.

Select up to 500 chats across views and choose **Review move…**. Check the current pins and sections, then choose a destination in **Mod Controls** from **Chat Sync 0.18.0**. Moving a chat can replace its current section or pin. The destination picker and batch preview distinguish identically named projects by folder or cloud backing and a short ID. Only **Apply batch on quit** queues the move. No shared sync folder is required.

For a shorter sidebar, enable **Saved views → Hide chats already shown above**. It hides a repeated Recents row only when an earlier, expanded group displays the same chat on the same host. Pending and snoozed requests stay visible. Disable the option to restore the native list. It defaults to off and stays on this computer.

## Desktop maintenance in 0.17.0

Open **Saved views → Desktop maintenance…** or choose **Desktop maintenance** from the plugin. Compare the plugin, prepared and running versions. After applying a change, fully quit ChatGPT including the tray, then reopen it from the applications menu on Linux or **ChatGPT (Desktop Mods)** on Windows.

- **Review cleanup** lists each cached copy, its size and why it will be kept or removed. **Remove unused copies** checks the preview again. The current and previous copies, running copies and anything whose use cannot be verified stay in place. Sizes are logical file sizes and actual disk space recovered can differ. The Linux launcher retries deferred housekeeping on a later launch. Legacy Linux copies require explicit cleanup.
- The sidebar indexes visible fork rows once per redraw. A background worker shares the local chat catalogue across windows, checks for database and layout changes and returns a smaller project lookup for visit tracking. **Refresh** forces a fresh read.
- The Windows launcher checks all required archives, including a separate webview when present. It remembers an unsupported package until the app or patch changes. **Apply desktop mods** retries the check. The original Start shortcut remains available.
- On an unrecognised build, run `python3 maintenance.py` or `py -3 maintenance.py` on Windows to compare archive metadata with the closest reviewed profile. This command is read-only. The patch still requires each feature’s compatibility checks to pass.

For optional saved view and animation sync, update **Desktop Mods** and **Chat Sync** together to 0.17.0 or later on each desktop. Text animations are now account-specific. Older local selections have no account label. When signed in to the right account, right-click a message and choose **Text effect rules… → Import older text animations…** only if all the older marks are yours. Skipping import leaves them stored locally.

## Install from Plugin Explorer

1. Open **Plugins → Add → Add marketplace**, choose the repository option and enter `https://github.com/Capronicus/codex-desktop-mods`.
2. Select **Capronicus Desktop Mods** in the marketplace picker, then install **Codex Desktop Mods**.
3. Open a new chat with the plugin and ask **Apply the desktop mods**. The plugin's local tools require Python 3.9 or later on PATH as `python3`. Chat Sync needs Python 3.10 or later. On Windows, if `py -3` works but `python3` opens the Store, run `py -3 setup_windows_python.py` from the extracted repository. This adds a second executable name beside your per-user Python interpreter. Plugin updates can then use the shipped manifests. If ChatGPT was already open, switch Chat Sync off and on in Settings > Plugins to refresh discovery.
4. Fully quit ChatGPT, including its tray window. On Windows, open **ChatGPT (Desktop Mods)** from Start. On Linux, open **ChatGPT** from the applications menu.

For the command-line marketplace workflow, run:

```sh
codex plugin marketplace add Capronicus/codex-desktop-mods
codex plugin add codex-desktop-mods@capronicus-desktop-mods
```

## Search and review local chats

Open **Search chat history** in the sidebar or press **Ctrl+K**. Type a phrase, filename, or error message to find matching user and assistant messages in current and archived local Codex chats. Each result shows a passage and its chat. Select a result to open the recorded turn. Older messages without a turn identifier open at the chat. Search reads plain and compressed local histories and builds its index on this computer when you first search.

Open a local chat and choose **Chat review** above the composer.

- **Branches** compares the current chat with a recorded parent, child, or sibling. It shows the last shared turn, excerpts of the divergent prompts and replies, and files they mention. You can also right-click a local chat and choose **Compare branches…**.
- **Next steps** saves a note against a turn. You can also right-click the turn and choose **Add next-step note…**. On reopening the chat, use **Jump** or **Mark done** above the composer. Notes stay on this desktop.
- **Token usage** ranks turns by their recorded token count. Select **Jump to turn** to inspect one. Input, cached input, output, and reasoning counts appear when available.

On supported builds, chats in a project or custom section sort with running chats first and the most recently updated chats next. Open **Saved views** and clear **Sort group chats by activity** to restore the desktop's previous order.

### Working across several chats

- Select **Next chat needing me** or press **Ctrl+Alt+J** to open the oldest pending Codex question or approval. Project and section headings show running and waiting counts. Select a group's waiting count to open its oldest request. Answering or resolving it updates the queue.
- Open **Saved views → Manage waiting requests…**, pick a duration and choose **Snooze** beside an individual question or approval. Choose 15 minutes, one hour or tomorrow at 9 AM local time. **Wake now** puts a pending request back in the queue early. An answered request drops out, including when you answer in another window.
- Right-click a project or custom section and choose **Sort chats in this group…**, or open **Saved views → Sort chats in a group…**. Each group can follow the sidebar default, keep the desktop's own order, put running chats first, or put chats waiting for you first. Switching back to the desktop order restores its saved sequence.
- Open **Project catch-up** above a local project's composer or from **Saved views**. It shows finished chats and recorded file edits since your previous visit, alongside questions that still need a response. Select an entry to reopen the relevant turn. The first visit starts tracking on this desktop.
- When two running local chats have recorded edits to the same file in the same Git worktree, **Shared files** appears in the sidebar. Select it to see the path and jump to either chat. Separate checkouts of the same repository are tracked independently.
- In **Ctrl+K**, choose **Files mentioned** to find paths in messages or **Files edited** for successful file changes recorded by Codex. **Current project only** narrows the results to the current local project. Shell commands that change a file without a file-change record do not appear as confirmed edits.
- Right-click a file path in a local chat and choose **File history across chats…** to see recorded edits to that path in the same worktree, including edits in archived chats. Select an edit to jump to its turn.
- Open **Saved views → Saved work sessions… → New session**, name the session and select its chats. **Open session** returns to the last active member. The session's sidebar lets you switch to each chat at its saved turn. A chat you have yet to read opens at the chat level.

Open **Saved views → Feature compatibility…** to see which features the running app loaded. After a desktop update you can also ask **Check desktop compatibility**. Independently verified groups can remain available on a partially compatible build. The report explains which native components need an update.

## Mod Controls

Right-click the pet in the chat margin or its floating window and choose **Mod Controls**. The panel opens in the main window. This shortcut needs **Codex Chat Sync** from the same marketplace.

If the pet menu shows only **Select All**, update **Codex Desktop Mods** to 0.11.0 or later and ask it to **Apply the desktop mods**. Fully quit ChatGPT, including the tray icon, then reopen it using the launcher in step 4 above.

Open **Chat sync → Device name and emoji** on each connected desktop. For example, set **🏠 Home** on one and **💼 Work** on the other. After sync, Desktop Mods 0.10.0 shows the origin emoji in the sidebar and the device name by the chat composer. Older histories can show **First seen on** when the original device is uncertain. Referenced local files still live on the computer where you saved them.

If a chat stays stuck during transfer, open **Sync folder health → Check folder**. For missing or damaged blocks, choose **Repair from this desktop** on a computer with a complete copy. Let your folder client finish, then check again on the receiving desktop.

Install **Codex Chat Sync** from the same marketplace, then open **Mod Controls** in the desktop sidebar. You can also ask Chat Sync to **Open Mod Controls**. The panel shows the last sync attempt, the last full success, and how many current chat revisions another desktop has acknowledged. **Pause sync** preserves the device name, sharing choices and local-only rules.

The six appearance switches work without connecting a folder.

## Bookmarks, saved views and cross-device sidebar tools

- Right-click a chat message or a selected phrase and choose **Bookmark message** or **Bookmark selection**. Give it a name in Mod Controls. Right-click the pet and choose **Bookmarks** to return to it. A changed phrase falls back to its message.
- Open **Saved views** at the top of the sidebar. Choose **New view** to combine a local project, origin device, last update and outstanding receipt. For example, save **Work this week** or **Tartarus awaiting Home**. Matches open the original local chats. An unknown origin cannot match a device filter. Bookmarks and saved views stay on this desktop.
- **Saved views** has a **Filter chats by title** box. It narrows the chosen view, or every local chat when no view is chosen.
- In **Mod Controls → Organize projects and sections**, use **Add to batch** to create nested groups, move sections or move several chats together. Preview the list, choose **Apply batch on quit**, then fully quit and reopen once.
- To share nesting, enable **Projects and sections** and **Subsection tree** in Mod Controls on each participating desktop. Parent links use shared group IDs. Each PC keeps its linked checkout path.
- When handing off a reply, optionally include a project file. The receiving PC can compare its linked copy and see **Same version**, **Changed here** or **Missing here**. The handoff includes the project-relative path and a SHA-256 fingerprint. File contents stay in their respective checkouts.

## Project subsections and group conversions

With **Codex Desktop Mods** and **Codex Chat Sync 0.15.1** installed, right-click a project heading and choose **Create subsection…**. The organizer selects that project as the parent. Enter a name and choose **Save change**. This also works for a ChatGPT project linked to a local Codex project on the signed-in account. For more actions, choose **Organize project…** or **Organize section…**, or open **Mod Controls → Organize projects and sections**. These local actions work with chat sync disconnected.

- Choose **Create subsection** to add a named group inside a project or custom section. The sidebar supports three levels, such as **Studio › Design › References**. A subsection collapses with either parent. Use the usual section menu to add chats.
- Choose **Convert section to project** to create a real local Codex project and move its local chats there. You can supply a folder. A previously demoted project restores its saved folder paths.
- Choose **Convert project to section** and select **Top-level sections**, a local project, or a custom section with room for the group and its children. **Move section** also moves an existing section between those locations. Cloud items in a promoted mixed section stay together in a subsection.

Click **Save change**, fully quit the desktop (including its tray window), and reopen it. The conversion uses Codex's project and chat APIs. Parent placement and remembered folder paths are specific to this desktop.

## Home and Work in 0.16.0

- **Mod Controls → Desktop builds** shows the running and staged mod fingerprints. On connected PCs, it shows what each device last reported. The same desktop patch has the same fingerprint on Windows and Linux. An older or closed app may show *unreported*.
- Select one or more local chats in the sidebar, right-click **Move to…**, and search for a project or subsection by name. Pick the full path, preview the move, then **Apply batch on quit**. Fully quit and reopen to apply it.
- Enable **Reading positions across devices** on both PCs. After you scroll in a synced local chat and both PCs sync, **Resume from Work** above the composer jumps to the turn you were reading. Each device keeps its own position. Only the chat and message identifiers, role and time travel.
- **Chat outline** above the composer (also on the message menu) lists prompts, bookmarks, and replies containing recognizable file references. It reads the local transcript on demand. Type to filter, then choose an entry to jump there.
- When handing off a project file in a Git checkout, **Compare** shows the sender’s branch, commit and any uncommitted changes alongside the receiving checkout. The branch and commit travel with the handoff. File contents stay on each PC.

## Animated words in chat

Select any phrase in your own message or an assistant reply. Right-click for **Gold shimmer**, **Fabulous rainbow** or the original pulse. Open **Text effect rules…** from a message to save or remove an exact, case-sensitive phrase rule for this account on this desktop. Manual selections take precedence over inline markup, then phrase rules.

Either author can write `[your phrase](#fx-gold)`, `[your phrase](#fx-rainbow)` or `[your phrase](#fx-pulse)`. Markdown-rendered links show their label. Plain-text messages also accept `[[rainbow|your phrase]]` and keep the typed delimiters visible. Inline code and code blocks stay literal. Reduced motion keeps the colours still.

Select words in a chat message, right-click the selection, and choose **Animate selected text**. The selected occurrence gets a gently pulsing highlight. Select any part of it and choose **Remove text animation** to clear it. This works in local Codex and ChatGPT messages, including your own. The marks are saved on this desktop and leave the message and copied text intact. With reduced motion enabled, the highlight stays still.

## Files, reply handoffs and chat actions

Update **Codex Desktop Mods** and **Codex Chat Sync** to **0.15.0** on both PCs, apply the desktop mods, then fully quit and reopen the app. Right-click a local assistant reply for **Open local copy** or **Hand off this reply**. Shift + right-click keeps the regular text menu. Right-click a local sidebar chat for **Chat branches** or a project for **Project sharing**.

Open **Mod Controls → Chat actions and sharing** for the handoff inbox, conflict comparison, project or folder exclusions and the 12-second desktop responsiveness check. [Using chat actions on Home and Work](plugins/chat-sync/README.md#chat-actions-on-home-and-work)

## Install Chat Organizer on Windows or Linux

In **Plugins**, refresh the **Capronicus Desktop Mods** marketplace. To add it for the first time, choose **Add → Add marketplace** and enter `https://github.com/Capronicus/codex-desktop-mods`. Select **Chat Organizer** and click **Install**. In a new chat, select the plugin and ask **“Preview a cleanup of my sidebar.”**

Chat Organizer uses the sidebar actions built into Codex desktop. It installs independently and needs no desktop patch, Python or sync folder. Read the [Chat Organizer guide](plugins/chat-organizer/README.md) for examples.

## Sync chats between desktops

Refresh **Capronicus Desktop Mods** in Plugin Explorer on each desktop and install **Codex Chat Sync**. Open a new chat and ask **Check chat sync status**. To connect a device, choose the local path to the same private, available-offline folder in Nextcloud, OneDrive or Google Drive. Each computer can use a different path. Installation starts disconnected.

With Desktop Mods and Chat Sync installed on both computers, ask each desktop to **enable colour sync and sync my colours now**. This exchanges chat, project and section colours, saved swatches and group overrides using the configured private folder.

Chat Sync 0.5.0 can also sync appearance and chat preferences, including themes, fonts, composer behaviour and chat detail level. [Set up settings sync](plugins/chat-sync/README.md#sync-appearance-and-chat-preferences).

Chat Sync 0.3.0 also offers **Enable sidebar sync**. Enable it on each participating desktop to exchange local project and custom section names and the project and section of each synced Codex chat. Choose a project folder separately on each computer.

Chat Sync 0.4.0 adds explicit project linking to local checkouts, per-chat delivery receipts, local-only rules for projects and chats, sidebar merge previews and undo, and an optional shared pin order and project/section order. Desktop Mods 0.7.0 shows the origin device and receipt status when you hover over a local chat title.

Read the [setup and conflict recovery guide](plugins/chat-sync/README.md).

## Windows

The launcher discovers the registered Microsoft Store package and stages a private app copy under `%LOCALAPPDATA%\OpenAI\Capronicus\CodexDesktopMods`. Allow several GB of free space. It verifies the original archive headers and updates their integrity records in the copied executable. For split packages it checks both `app.asar` and `webview.asar`. Modifying the copy invalidates its Microsoft Store signature. The signed Store installation stays available through the original **ChatGPT** shortcut. Computers managed by an application-control policy may block the modified copy.

Starting **ChatGPT (Desktop Mods)** checks for Store updates, rebuilds a compatible copy, and starts it with the installed package identity. An incompatible update opens the standard app and reports the reason. To remove the shortcut and cache, quit the modded app and ask the plugin to **Remove the desktop mods**.

For manual installation, download and extract this repository, open PowerShell in the extracted folder and run `py -3 windows_mods.py install`. Use `py -3 windows_mods.py status` to check it or `py -3 windows_mods.py uninstall` to remove it.

## Sidebar colours

Right-click a project, chat or custom section heading and choose **Project colour…**, **Chat colour…** or **Section colour…**. Shift + right-click opens the picker directly. A preset applies immediately. For a custom colour, drag around the wheel to pick a hue, move toward the centre for less saturation, then set the **Brightness** bar and click **Apply custom colour**. With the wheel focused, Left and Right adjust hue and Up and Down adjust saturation. Hold Shift for larger steps.

![A project colour picker showing amber on the wheel and brightness at 81%](images/colour-picker.png)

- A project’s chats inherit its colour, including when they appear in Recents. Pick a colour for one chat to override it, or choose **Use project colour** to restore inheritance.
- A custom section colours its heading and any chats with no individual or project colour. Resetting an override restores the next colour in that order. The section colour follows its members into Recents.
- Enable **Override all chat colours** in a project or section picker to give all its chats the group colour, including chats in Recents and future members. Switch it off to save the group’s current colour to each member chat. You can then recolour individual chats. A section override takes priority when both groups have one.
- Use the wheel and **Save swatch** to keep a colour for any picker. Click a saved swatch to apply it. Use **Remove…** in Saved colours to delete one.
- A thin line in the sidebar gutter joins a local chat to its branch when both are visible in the same list. It reads the saved parent ID and follows the native sidebar order.
- The project title keeps its chosen colour. For the first day after an update, a chat title shows its exact project colour or its individual override. It gradually dims to 75% brightness by day 14, keeping the same hue.
- A thin outline marks pinned chats in light and dark themes.

## Timestamps and token use

Messages show their local date and time when the chat history provides a timestamp. On a completed Codex turn, **225 tokens this turn · 340 chat total** means the model used 225 input and output tokens across the calls for that turn, bringing the recorded conversation total to 340. Reopening the chat shows the counts through each reply. Regular ChatGPT conversations show timestamps when available.

A finished reply also shows how long its turn took, such as **took 42 s**. Hover over the token count for the input, cached, output and reasoning tokens of that turn when the history records them.

The mod reads usage from both plain and compressed local Codex histories. Reopening a compressed chat shows its recorded timestamps and token counts. Missing usage stays blank.

![A test chat showing two reply timestamps and the running token total](images/chat-details.png)

## Wider chats and the pet dock

On wide windows the messages and composer expand together, leaving the Sources and Outputs card clear. Your selected pet sits in the right margin and runs in place as you scroll. Scrolling down makes it run right, scrolling up makes it run left, and it settles when scrolling stops. The dock gives way when the window gets narrow.

Click the pet to open its floating window, or summon it with the usual desktop pet command. Closing that window returns it to the chat. The dock uses the desktop’s selected artwork and respects reduced motion.

## Manual Linux installation

Use Python 3 on Linux. Allow approximately 1 GB of free space for the cached app copy. Download and extract the repository, then run this from the extracted folder as your normal user.

```sh
python3 sidebar-colours.py install
```

Fully quit ChatGPT, then reopen **ChatGPT** from your applications menu. The launcher runs the patched copy under your user cache. Your colours stay in the desktop profile. To upgrade from an earlier release, run the same install command from the new download once.

## Linux desktop updates

The launcher checks the cached executable and archive sizes against the saved build manifest. It rebuilds a missing or truncated copy on the next launch.

After the package manager updates ChatGPT, open **ChatGPT** from the applications menu as usual. On the first launch, the mods check the new package and rebuild the cached copy if the required app components are compatible. Later launches reuse that copy.

If an update changes an integration the mods depend on, the launcher opens stock ChatGPT and reports the reason. Your colours stay saved. The launcher checks again when the desktop package changes. To pick up support added in a newer mod release, download it and rerun the install command.

## Remove or recover on Linux

Fully quit ChatGPT. From the extracted folder, run the following command and reopen ChatGPT from the applications menu.

```sh
python3 sidebar-colours.py uninstall
```

If you already removed the download, use the installed script.

```sh
python3 "${XDG_DATA_HOME:-$HOME/.local/share}/codex-sidebar-colours/sidebar-colours.py" uninstall
```

To start the stock app directly after quitting the modded instance, run `/usr/bin/chatgpt`.

## After a desktop update

If the mods stop applying after an app update, ask the plugin **“Check desktop compatibility.”** It lists the renderer modules that changed. Maintainers can run the same check on any build and get candidate catalogue entries:

```sh
python3 tools/catalogue_report.py /usr/lib/chatgpt/resources/app.asar --candidates new-modules.json
```

Add `--record tests/fixtures/renderer` to save the supported modules locally. `python3 tests/renderer_fixtures.py` then runs every adapter over them without the desktop app. The recordings are excerpts of the app and are ignored by Git.

On Windows, the first launch after an app update shows a small progress window while the patched copy is rebuilt.

## Tests

Linux builds `26.1201.41126`, `26.1209.41427`, `26.1215.41732`, `26.1215.61830` and `26.1218.102019` split the app and renderer into `app.asar` and `webview.asar`. The patcher now stages both archives, preserves their separate file offsets and integrity records, and rebuilds when either archive changes. Each build has a separate profile for all 27 feature groups. The 26.1209 profile covers both copies of the sidebar row, the shared chat menu and the new desktop services for opening chats and the pet overlay. On 26.1218, one shared file supplies the sidebar row, chat menu, activity projection and desktop links. The tests check that all edits survive together and that a change to the shared file disables the patch. Older monolithic desktop profiles remain available.

`python3 tests/split_archives.py` checks split and monolithic archives, input preservation, destination symlink protection and renderer update invalidation. Run `python3 tests/renderer_1218.py` for 26.1218 or the corresponding `renderer_1215.py`, `renderer_1209.py` or `renderer_1201.py` test for an older build to check its hooks, imported modules and generated syntax. With a staged patched desktop, `xvfb-run -a node tests/linux_renderer.cjs /path/to/ChatGPT` exercises native waiting requests, snoozing, project catch-up, reply navigation, chat menus and colour persistence in a disposable profile with a loopback model. On 26.1209, 26.1215 and 26.1218 it also checks the wide layout and opens the floating pet window. The 26.1218 test opens the colour picker from the native project menu.

`python3 tests/renderer_1120.py` validates every patched component against a locally installed Linux `26.1120.50957` archive, including native module references and generated JavaScript syntax. It skips other desktop builds. `python3 tests/feature_compatibility.py` checks that profile mappings are restricted to reviewed builds and that changed inputs disable their dependent features.

The **Windows desktop mods** workflow runs on relevant pull requests, main and release tags (`v*`). You can also run it manually from Actions. It exercises the waiting queue across two browser windows, then launches the patched Microsoft Store app with a disposable profile. A loopback test model supplies a real pending question and a completed chat for the snooze, navigation and project catch-up checks.

Run the history reader and launcher tests from the repository folder. They use synthetic chat history and disposable desktop packages.

```sh
node tests/chat-details.cjs
python3 tests/updates.py
```

With the Linux desktop app and Google Chrome installed, run `node tests/sidebar-colours.cjs` to check the rendered colours in both themes, `node tests/sections.cjs` for section inheritance and `node tests/chat-layout.cjs` to check chat width, panel clearance and scroll behaviour. Run `node tests/saved-views.cjs` for the sidebar view editor, title filter and receipt filters, and `node tests/marks-bridge.cjs` for sharing saved views and text animations. Run `node tests/animated-words.cjs` to check the selected occurrence, persistence and reduced motion.
