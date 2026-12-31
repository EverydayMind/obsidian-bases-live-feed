## Obsidian Feed Bases

![](screenshot.png)

Browse and edit Markdown notes in [Obsidian Bases](https://help.obsidian.md/bases) using Live Preview.

- Filter and sort notes in Bases. The feed sorts by note title by default.
- Keep the current note's title visible as you scroll.
- Edits are automatically saved back to the source file.
- Click note titles to open them or use context menus for more options.

## Install this build

Requires Obsidian 1.10.0 or later. Inline editing has been tested on Obsidian 1.14.4 for Windows.

1. If building from source, run `npm install` and `npm run build`.
2. Copy `main.js`, `manifest.json`, and `styles.css` into `<Vault>/.obsidian/plugins/feed-bases/`.
3. Restart Obsidian and enable **Feed Bases** in **Settings → Community plugins**.

### Install the upstream version via BRAT

1. Install the [BRAT plugin](obsidian://show-plugin?id=obsidian42-brat) under Community Plugins.
2. Open BRAT settings and click "Add beta plugin".
3. Enter the URL of this repository: `https://github.com/edrickleong/obsidian-feed-bases`.
4. Under "Select a version", choose the Latest version.
5. Click "Add plugin".

## Usage

1. Open a base and select **Feed** in the view type selector.
2. Select a note's body to edit it. You can also toggle task checkboxes directly.
3. Press **Esc** to return to the feed, then use **Page Up** or **Page Down** to move between notes.

Use **Show note properties (experimental)** to include the properties panel when your Obsidian settings allow it.

## Performance and compatibility

The feed mounts editors for the visible notes and one extra note on each side. It measures each row as its content changes and releases editors as they leave this range. An editor with focus stays mounted while you scroll. If a save changes its sort position, the note stays in place until focus moves away.

Inline editing uses Obsidian's internal Markdown embed API. If the editor is unavailable, the feed displays a read-only preview with a notice. Select the title to open the note in Obsidian.

## License

This project is licensed under the MIT License.
