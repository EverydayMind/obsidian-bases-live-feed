import { equal, ok, sleep, suite } from "./harness.mjs";

const files = {
  "M.base": `filters:
  and:
    - file.ext == "md"
views:
  - type: bases-live-feed-view
    name: Main
    showTags: true
    enableThreads: true
`,
};
for (let i = 1; i <= 30; i++)
  files[`M ${String(i).padStart(2, "0")}.md`] =
    `---\ntags: [one, two]\n---\nstart of M${i}\n\n- [ ] box ${i}\n\nlast of M${i}\n`;

/** Space between the header of the first note and its text. */
const gap = async (app, text) => {
  // The notes are filled one by one, and not always from the top.
  await app.until(
    (selector) => !!window.e2e.rows()[0]?.querySelector(selector),
    [text],
    { label: "the text of the first note" },
  );
  return app.run((selector) => {
    const row = window.e2e.rows()[0];
    const header = row.querySelector(".bases-live-feed-entry-header");
    const text = row.querySelector(selector);
    return (
      text.getBoundingClientRect().top - header.getBoundingClientRect().bottom
    );
  }, text);
};

// This covers the layout and the code paths of the mobile app, not its
// touch input, its on-screen keyboard or the engines of iOS and Android.
await suite(
  "mobile",
  { files, mobile: true },
  {
    "a phone shows the feed without gaps or overflow": async (app) => {
      await app.send("Emulation.setDeviceMetricsOverride", {
        width: 390,
        height: 800,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await app.until(() => document.body.classList.contains("is-phone"));
      await app.open("M.base", { wait: ".cm-line" });
      ok((await gap(app, ".cm-line")) < 40, `${await gap(app, ".cm-line")} px`);
      equal(
        await app.run(() =>
          window.e2e.rows().some((row) => row.scrollWidth > window.innerWidth),
        ),
        false,
        "overflow",
      );
    },
    "text typed in a note is saved": async (app) => {
      await app.clickLine("M 01", "last of M1");
      await app.type(" typed");
      await sleep(2500);
      ok(/last of M1 typed/.test(await app.read("M 01.md")), "saved");
    },
    "reading view and scrolling work": async (app) => {
      await app.click(await app.at(".bases-live-feed-mode"));
      await app.until(
        () => !!window.e2e.leaf().querySelector(".markdown-preview-view p"),
      );
      ok((await gap(app, ".markdown-preview-view p")) < 40, "gap");
      await app.wheel({ x: 200, y: 500 }, 4000);
      await app.until(() =>
        window.e2e.rows().some((row) => Number(row.dataset.index) > 12),
      );
    },
  },
);
