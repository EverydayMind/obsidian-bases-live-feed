import { readFile } from "node:fs/promises";

// React DOM can create <script> elements, for example to preload a script file.
// The feed never does that, and the community directory rejects plugins that
// can. This esbuild plugin takes the ability out of the bundled React DOM: the
// code that would create a script element throws an error instead.

const REACT_DOM = /[\\/]react-dom-client\.production\.js$/;

// [code to remove, how often React DOM contains it]
const CREATES_SCRIPT = [
  [/\b[\w$]+\.createElement\("script"\)/g, 3],
  [
    /\b([\w$]+) = [\w$]+\.createElement\("div"\);\s*\1\.innerHTML = "<script>\\x3c\/script>";\s*\1 = \1\.removeChild\(\s*\1\.firstChild\s*\);/g,
    1,
  ],
];

const REFUSE = `
function refuseScriptElement() {
  throw Error("Live Feed for Bases does not create script elements.");
}
`;

export const withoutScriptElements = {
  name: "without-script-elements",
  setup(build) {
    build.onLoad({ filter: REACT_DOM }, async ({ path }) => {
      let contents = await readFile(path, "utf8");
      for (const [pattern, expected] of CREATES_SCRIPT) {
        const found = contents.match(pattern)?.length ?? 0;
        if (found !== expected)
          throw new Error(
            `React DOM has changed: ${pattern} matches ${found} times instead of ${expected}.`,
          );
        contents = contents.replace(pattern, (code) =>
          code.endsWith(";")
            ? "refuseScriptElement();"
            : "refuseScriptElement()",
        );
      }
      return { contents: contents + REFUSE, loader: "js" };
    });
  },
};
