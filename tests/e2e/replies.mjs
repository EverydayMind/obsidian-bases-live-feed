import { equal, ok, sleep, suite } from "./harness.mjs";

const VIEW = "bases-live-feed-view";
const view = (filter) =>
  `filters:\n  and:\n    - ${filter}\nviews:\n  - type: ${VIEW}\n    name: Main\n    enableThreads: true\n`;
const reply = (parent, body = "reply") =>
  `---\nlive_feed_parent: "[[${parent}]]"\n---\n${body}\n`;
const files = {
  "T.base": view('file.name.startsWith("T ")'),
  "N.base": view('file.inFolder("새 폴더")'),
  "K.base": view("keep == true"),
  "T a.md": "root a\n",
  "T b.md": reply("T a", "b replies to a"),
  "T c.md": reply("T b", "c replies to b"),
  "T d.md": reply("T d", "self"),
  "T e.md": reply("T d", "replies to self-reference"),
  "T f.md": reply("T g", "cycle"),
  "T g.md": reply("T f", "cycle"),
  "T h.md": reply("T g", "tail of the cycle"),
  "T i.md": reply("Missing", "no parent"),
  "T j.md": "---\nlive_feed_parent: T a\n---\nplain text, not a link\n",
  "T k.md":
    '---\nlive_feed_parent:\n  - "[[T a|alias]]"\n  - "[[T d]]"\n---\nlist\n',
  "K 1.md": "---\nkeep: true\n---\nkept\n",
  "새 폴더/그의 '말' & 100%.md": "quoted\n",
  "새 폴더/원문 노트.md": "원문\n",
  "새 폴더/tag #1.md": "cannot be linked\n",
};

const replyButton = 'button[aria-label^="Reply to"]';
const modalButton = (app, text) =>
  app.until(
    (text) => {
      const button = [...document.querySelectorAll(".modal button")].find(
        (b) => b.textContent === text,
      );
      const r = button?.getBoundingClientRect();
      return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
    },
    [text],
    { label: `button ${text}` },
  );
const setField = (app, index, value) =>
  app.until(
    (index, value) => {
      const input = document.querySelectorAll(".modal input")[index];
      if (!input) return false;
      input.value = value;
      input.dispatchEvent(new Event("input"));
      return true;
    },
    [index, value],
  );
const openReply = async (app, note) => {
  await app.click(await app.at(replyButton, note));
  await app.until(() => document.activeElement?.tagName === "TEXTAREA", [], {
    label: "dialog",
  });
};
const list = (app) =>
  app.run(() =>
    window.app.vault
      .getMarkdownFiles()
      .map((f) => f.path)
      .sort(),
  );
const closed = (app) =>
  app.until(() => !document.querySelector(".modal"), [], { label: "closed" });
const setParent = (app, note, value) =>
  app.run(
    (note, value) =>
      window.app.fileManager.processFrontMatter(
        window.app.vault.getFileByPath(`${note}.md`),
        (f) => {
          f.live_feed_parent = value;
        },
      ),
    note,
    value,
  );

await suite(
  "replies",
  { files },
  {
    "every link case is shown once at the right level": async (app) => {
      await app.open("T.base", { wait: ".cm-content" });
      const seen = new Map();
      for (let top = 0; top < 3000; top += 250) {
        await app.run(
          (top) =>
            void (window.e2e.leaf().querySelector(".bases-view").scrollTop =
              top),
          top,
        );
        await sleep(40);
        const rows = await app.run(() =>
          window.e2e
            .rows()
            .map((r) => [
              r.querySelector(".bases-live-feed-entry-title").textContent,
              r.classList.contains("is-reply"),
              r.dataset.index,
            ]),
        );
        for (const [note, isReply, index] of rows) {
          const known = seen.get(note);
          ok(!known || known[1] === index, `${note} appears twice`);
          seen.set(note, [isReply, index]);
        }
      }
      equal(
        [...seen]
          .sort()
          .map(([note, [isReply]]) => note.slice(2) + (isReply ? "+" : ""))
          .join(" "),
        "a b+ c+ d e+ f g h i j k+",
      );
      await app.run(
        () =>
          void (window.e2e.leaf().querySelector(".bases-view").scrollTop = 0),
      );
    },
    "collapsing the original hides its replies": async (app) => {
      await app.until(
        () => window.e2e.titles().slice(0, 3).join() === "T a,T b,T c",
      );
      equal(
        await app.run(
          () =>
            window.e2e.scope("T a").querySelector(".bases-live-feed-count")
              .textContent,
        ),
        "3 replies",
      );
      await app.click(await app.at(".bases-live-feed-toggle", "T a"));
      await app.until(() => window.e2e.titles()[1] === "T d");
      await app.click(await app.at(".bases-live-feed-toggle", "T a"));
      await app.until(() => window.e2e.titles()[1] === "T b");
    },
    "editing the parent property does not move the focused reply": async (
      app,
    ) => {
      await app.clickLine("T b", "b replies to a");
      await setParent(app, "T b", "[[T i]]");
      await sleep(250);
      equal(
        await app.run(() => [
          window.e2e.titles().slice(0, 3).join(),
          window.e2e.focused("T b"),
        ]),
        ["T a,T b,T c", true],
      );
      await app.key("Escape");
      await app.until(
        () => window.e2e.titles().slice(0, 2).join() === "T a,T k",
        [],
        { label: "moved after focus left" },
      );
      await setParent(app, "T b", "[[T a]]");
      await app.until(() => window.e2e.titles()[1] === "T b");
    },
    "a focused reply stays when its thread moves below a collapsed note":
      async (app) => {
        await app.click(await app.at(".bases-live-feed-toggle", "T d"));
        await app.clickLine("T c", "c replies to b");
        await app.compose("한");
        await setParent(app, "T b", "[[T d]]");
        await sleep(250);
        equal(await app.run(() => window.e2e.focused("T c")), true, "focus");
        await app.type("한");
        await app.key("Escape");
        await app.until(() => !window.e2e.titles().includes("T c"));
        await setParent(app, "T b", "[[T a]]");
        await app.until(() => window.e2e.titles()[2] === "T c");
        await app.until(
          () =>
            !!window.e2e
              .view("T c")
              ?.state.doc.toString()
              .includes("c replies to b한"),
          [],
          { label: "composed text" },
        );
        await app.click(await app.at(".bases-live-feed-toggle", "T d"));
      },
    "a row that replaces a removed one is still measured": async (app) => {
      await app.click(await app.at(".bases-live-feed-toggle", "T a"));
      await app.until(() => window.e2e.titles()[1] === "T d");
      await sleep(150);
      const gap = await app.run(async () => {
        const rows = () => window.e2e.rows();
        const probe = rows()[1]
          .querySelector(".bases-live-feed-entry-content")
          .createDiv();
        probe.style.height = "150px";
        await new Promise((r) => setTimeout(r, 150));
        const [, first, second] = rows();
        const gap = second.offsetTop - first.offsetTop - first.offsetHeight;
        probe.remove();
        return Math.abs(gap);
      });
      ok(gap <= 1, `next row is off by ${gap}px`);
      await app.click(await app.at(".bases-live-feed-toggle", "T a"));
      await app.until(() => window.e2e.titles()[1] === "T b");
    },
    "cancel creates nothing, and Escape keeps the draft": async (app) => {
      const before = await list(app);
      await openReply(app, "T a");
      await app.type("draft text");
      await app.key("Escape");
      await closed(app);
      await openReply(app, "T a");
      equal(
        await app.run(() => document.querySelector(".modal textarea").value),
        "draft text",
      );
      await app.click(await modalButton(app, "Cancel"));
      await closed(app);
      await openReply(app, "T a");
      equal(
        await app.run(() => document.querySelector(".modal textarea").value),
        "",
        "after Cancel",
      );
      await app.key("Escape");
      await closed(app);
      equal(await list(app), before);
    },
    "a double click creates one linked note and leaves the original alone":
      async (app) => {
        const before = await list(app);
        const original = await app.read("T a.md");
        await openReply(app, "T b");
        ok(
          /linked to the original note, “T a”/.test(
            await app.run(
              () =>
                document.querySelector(".modal .setting-item-description")
                  ?.textContent,
            ),
          ),
          "explains the link",
        );
        await app.type("한글 답글\n둘째 줄");
        const create = await modalButton(app, "Create");
        await app.click(create);
        await app.click(create, { clickCount: 2 });
        await closed(app);
        const added = (await list(app)).filter((p) => !before.includes(p));
        equal(added.length, 1, `created ${added}`);
        ok(/^T a - Reply \d{8}-\d{6}\.md$/.test(added[0]), added[0]);
        equal(
          await app.read(added[0]),
          '---\nlive_feed_parent: "[[T a]]"\n---\n한글 답글\n둘째 줄\n',
        );
        equal(await app.read("T a.md"), original);
        await app.until(
          (name) => !!window.e2e.scope(name)?.classList.contains("is-reply"),
          [added[0].slice(0, -3)],
          { label: "shown as a reply" },
        );
      },
    "a taken name gets a number, also when only the case differs": async (
      app,
    ) => {
      for (const [name, expected] of [
        ["T A", "T A 2.md"],
        ["t a", "t a 3.md"],
      ]) {
        const before = await list(app);
        await openReply(app, "T a");
        await setField(app, 0, name);
        await app.click(await modalButton(app, "Create"));
        await closed(app);
        equal(
          (await list(app)).filter((p) => !before.includes(p)),
          [expected],
        );
      }
    },
    "text typed while the note is created is refused, not lost": async (
      app,
    ) => {
      await app.run(() => {
        const { vault } = window.app;
        const create = vault.create;
        vault.create = async (...args) => {
          await new Promise((r) => setTimeout(r, 300));
          delete vault.create;
          return create.apply(vault, args);
        };
      });
      const before = await list(app);
      await openReply(app, "T a");
      await app.type("whole text");
      // The name of the original would make the reply link to itself.
      await setField(app, 0, "T a");
      await app.click(await modalButton(app, "Create"));
      await app.type(" too late");
      await app.key("Escape");
      await sleep(500);
      const added = (await list(app)).filter((p) => !before.includes(p));
      equal(added.length, 1, `created ${added}`);
      ok(
        added[0] !== "T a.md" &&
          /\nwhole text\n$/.test(await app.read(added[0])),
      );
      await openReply(app, "T a");
      equal(
        await app.run(() => document.querySelector(".modal textarea").value),
        "",
        "draft",
      );
      await app.key("Escape");
      await closed(app);
      await app.run(
        (path) => window.app.vault.delete(window.app.vault.getFileByPath(path)),
        added[0],
      );
      await app.until(
        (n) => !window.e2e.titles().includes(n),
        [added[0].slice(0, -3)],
      );
    },
    "a missing folder is reported and nothing is lost": async (app) => {
      const before = await list(app);
      await openReply(app, "T a");
      await app.type("keep me");
      await setField(app, 1, "없는 폴더");
      await app.click(await modalButton(app, "Create"));
      const message = await app.until(() => {
        const alert = document.querySelector(".modal [role=alert]");
        return alert?.checkVisibility() && alert.textContent;
      });
      ok(/does not exist/.test(message), message);
      equal(
        await app.run(() => document.querySelector(".modal textarea").value),
        "keep me",
      );
      await app.click(await modalButton(app, "Cancel"));
      await closed(app);
      equal(await list(app), before);
    },
    "Korean and quoted paths work, and unlinkable ones are refused": async (
      app,
    ) => {
      await app.open("N.base", { wait: ".cm-content" });
      for (const note of ["그의 '말' & 100%", "원문 노트"]) {
        const before = await list(app);
        await openReply(app, note);
        await app.type("답");
        await app.click(await modalButton(app, "Create"));
        await closed(app);
        const [path, ...rest] = (await list(app)).filter(
          (p) => !before.includes(p),
        );
        equal(rest, []);
        ok(path.startsWith("새 폴더/"), path);
        const parent = await app.until(
          (p) => {
            const { metadataCache, vault } = window.app;
            const link = metadataCache.getFileCache(vault.getFileByPath(p))
              ?.frontmatterLinks?.[0];
            return (
              link && metadataCache.getFirstLinkpathDest(link.link, p)?.basename
            );
          },
          [path],
          { label: "parent link" },
        );
        equal(parent, note);
        // The new row moves the notes below it.
        await app.until(
          (name) => window.e2e.titles().includes(name),
          [path.slice(path.lastIndexOf("/") + 1, -3)],
          { label: "new row" },
        );
      }
      await app.run(
        () =>
          void (window.e2e.leaf().querySelector(".bases-view").scrollTop = 0),
      );
      await app.click(await app.at(replyButton, "tag #1"));
      ok(
        /cannot link/.test(
          await app.until(
            () => document.querySelector(".modal p")?.textContent,
          ),
        ),
        "explains why",
      );
      equal(
        await app.run(() => !!document.querySelector(".modal textarea")),
        false,
      );
      await app.key("Escape");
      await closed(app);
    },
    "a reply outside the filter is announced with a link": async (app) => {
      await app.open("K.base", { wait: ".cm-content" });
      await openReply(app, "K 1");
      await app.type("hidden");
      await app.click(await modalButton(app, "Create"));
      await closed(app);
      const link = await app.until(
        () => document.querySelector(".notice a")?.textContent,
        [],
        { label: "notice" },
      );
      ok(/^Open K 1 - Reply/.test(link), link);
      await sleep(500); // The notice slides in.
      await app.click(
        await app.run(() => {
          const r = document.querySelector(".notice a").getBoundingClientRect();
          return { x: r.x + 10, y: r.y + r.height / 2 };
        }),
      );
      await app.until(
        () => /^K 1 - Reply/.test(window.app.workspace.getActiveFile()?.path),
        [],
        { label: "link opens the reply" },
      );
      await sleep(300); // Obsidian fails if a tab closes before it has loaded.
      await app.run(() => window.app.workspace.activeLeaf.detach());
      await app.until(() => window.e2e.titles().length === 1);
      equal(await app.titles(), ["K 1"]);
    },
    "renaming and deleting the original": async (app) => {
      await app.open("T.base", { wait: ".cm-content" });
      await app.run(() =>
        window.app.fileManager.renameFile(
          window.app.vault.getFileByPath("T a.md"),
          "T 0.md",
        ),
      );
      await app.until(
        () =>
          window.app.vault.adapter
            .read("T b.md")
            .then((t) => t.includes("[[T 0]]")),
        [],
        { label: "links follow the rename" },
      );
      await app.until(
        () =>
          window.e2e.titles()[0] === "T 0" &&
          !!window.e2e.scope("T b")?.classList.contains("is-reply"),
      );
      await app.run(() =>
        window.app.vault.delete(window.app.vault.getFileByPath("T 0.md")),
      );
      await app.until(
        () =>
          !!window.e2e.scope("T b") &&
          !window.e2e.scope("T b").classList.contains("is-reply"),
        [],
        { label: "reply stands alone" },
      );
    },
  },
);
