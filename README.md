# Live Feed for Bases

![A feed of notes, one of them being edited in Live Preview](screenshot.png)

Edit the notes in an [Obsidian Bases](https://help.obsidian.md/bases) result in place, in one scrolling feed.

- Edit any note in Live Preview without opening it. Changes are saved to the note itself.
- Complete tasks with your [Tasks](https://github.com/obsidian-tasks-group/obsidian-tasks) hotkey.
- Collapse notes, and collapse the groups you set up in Bases.
- Switch the whole feed to reading view, with an optional height limit for long notes.
- Show the created date, modified date and tags of each note.
- Reply to a note with a new linked note, and read the replies as a thread.

Live Feed for Bases started from [Feed Bases](https://github.com/edrickleong/obsidian-feed-bases) by Edrick Leong. The two plugins use different IDs, so you can have both enabled.

## Install

Requires Obsidian 1.16.0 or later with the **Bases** core plugin turned on.

1. Run `npm ci` and `npm run build`, or download `main.js`, `manifest.json` and `styles.css` from a release.
2. Copy the three files to `<Vault>/.obsidian/plugins/bases-live-feed/`.
3. Restart Obsidian and turn on **Live Feed for Bases** in **Settings → Community plugins**.

## Use the feed

1. Open a base, add a view and choose **Live Feed** as its layout. Filters, sorting and groups work as in any other view. Without sorting or groups, notes are ordered by title.
2. Select the body of a note to edit it.
3. Press **Esc** to leave the editor, then **Page Up** or **Page Down** to move between notes.

A note you are editing stays where it is, even if saving it changes the sort order, its group or its thread. It moves when you leave it.

The button at the top right switches between Live Preview and reading view. The base file stores this choice, so it also applies in other tabs and on other devices.

### View options

| Option | Default | What it does |
|---|---|---|
| **Show notes in** | Live Preview | The same setting as the button at the top right. |
| **Show created date** | Off | Uses the file date. Copying or syncing a vault can change it. |
| **Show modified date** | Off | |
| **Show tags** | Off | Tags from the properties and from the text, each one once. |
| **Limit note height in reading view** | No limit | Longer notes get a **Show more** button. The whole note is still rendered, so this does not make the feed faster. |
| **Show replies as threads** | Off | See [Replies](#replies). |
| **Show note properties (experimental)** | Off | Also needs **Settings → Editor → Properties in document** to be visible. |

Notes and groups that you collapse or expand are remembered until you close the tab.

### Tasks

In the feed, the hotkey of **Tasks: Toggle task done** completes the task on the line you are editing. Recurring tasks work too. If you prefer another hotkey, assign one to **Live Feed for Bases: Toggle task done** in **Settings → Hotkeys**. To leave the Tasks hotkey alone, turn off **Use the Tasks hotkey in the feed** in the plugin settings.

If several commands share the hotkey, Obsidian runs only the first one. The feed reacts only if that is the Tasks command.

### Replies

Turn on **Show replies as threads**, then select the reply button in the header of a note. Each reply is a normal note with a link to the original in its properties:

```yaml
live_feed_parent: "[[Original note]]"
```

- Threads have one level. A reply to a reply is linked to the original note.
- The original note is never changed.
- A reply appears in the feed only if it matches the filters of the view. Otherwise a notice links to it.
- The link follows a renamed note only while **Settings → Files and links → Automatically update internal links** is on.
- You cannot reply to a note whose path contains `#`, `^`, `|`, `[` or `]`, because Obsidian cannot link to it.

## Switch from Feed Bases, and back

Views of the **Feed** type are not converted. Duplicate the view and change the layout of the copy to **Live Feed**. Filters, sorting, groups and properties stay the same.

To go back, use your old view and turn off Live Feed for Bases. Your edits and replies are normal notes and stay in the vault. Obsidian shows a message for Live Feed views while the plugin is off.

## Compatibility

Inline editing and the Tasks hotkey use parts of Obsidian that are not in its public API. An Obsidian update can break them. If the editor is not available, the feed shows the rendered note and a notice.

| | |
|---|---|
| Tested | Obsidian 1.16.2 on Windows 11, with Tasks 8.7.0 and 8.8.1 and Outliner 4.16.6, in tabs, split panes, popout windows and embedded bases |
| Not tested | Other Obsidian versions, macOS, Linux, iOS, Android, typing with a real input method editor (only simulated composition was tested) |

The plugin makes no network requests.

## Development

```bash
npm ci
npm run dev        # rebuild on change
npm run lint
npm test           # unit tests
npm run build
npm run test:e2e   # tests in a real Obsidian, Windows only
```

`npm run test:e2e` starts the installed Obsidian with a temporary profile and vault, so your own vaults are not used. Set `E2E_PLUGINS_DIR` to a folder that contains `feed-bases`, `obsidian-tasks-plugin` and `obsidian-outliner`. Run some suites only with `npm run test:e2e -- fold tasks`.

`node scripts/generate-fixture-vault.mjs` creates a vault with sample notes, and `node tests/e2e/measure.mjs 1000` compares the speed with Feed Bases 0.3.0.

## License

[MIT](LICENSE)
