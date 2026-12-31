import assert from "node:assert/strict";
import { test } from "node:test";
import type { App } from "obsidian";
import { hotkeyContext, winningCommandId } from "../src/integrations/hotkeys";
import { Keymap } from "./obsidian-stub";

const tasks = "obsidian-tasks-plugin:toggle-done";
const ctrlL = { key: "l", keyCode: 76, ctrlKey: true } as KeyboardEvent;
const binding = { key: "L", modifiers: "Ctrl" };
const baked = { bakedIds: [tasks], bakedHotkeys: [binding] };

function winner(hotkeyManager?: object, event = ctrlL) {
  const commands = { commands: { [tasks]: {}, other: {} } };
  return winningCommandId({ hotkeyManager, commands } as unknown as App, event);
}

test("the first registered match wins a conflict in either order", () => {
  for (const bakedIds of [
    [tasks, "other"],
    ["other", tasks],
  ]) {
    const manager = { bake() {}, bakedIds, bakedHotkeys: [binding, binding] };
    assert.equal(winner(manager), bakedIds[0]);
  }
});

test("removed commands and nonmatching shortcuts are skipped", () => {
  const manager = {
    bake() {},
    bakedIds: ["removed", "other", tasks],
    bakedHotkeys: [binding, { ...binding, modifiers: "Alt" }, binding],
  };
  assert.equal(winner(manager), tasks);
  assert.equal(
    winner(manager, { key: "k", keyCode: 75, ctrlKey: true } as KeyboardEvent),
    null,
  );
});

test("Ctrl+ㅣ matches Ctrl+L on a Hangul keyboard", () => {
  const event = { ...ctrlL, key: "ㅣ" };
  assert.equal(winner({ ...baked, bake() {} }, event), tasks);
});

test("shifted digits use the physical digit and punctuation keeps its key", () => {
  const event = {
    key: "!",
    keyCode: 49,
    altKey: true,
    ctrlKey: true,
    metaKey: true,
    shiftKey: true,
  } as KeyboardEvent;
  assert.deepEqual(hotkeyContext(event), {
    key: "!",
    vkey: "1",
    modifiers: "Alt,Ctrl,Meta,Shift",
  });
  assert.equal(hotkeyContext({ ...event, key: "?", keyCode: 191 }).vkey, "?");
});

test("each lookup picks up customized or cleared shortcuts after baking", () => {
  const manager = {
    bakedIds: [tasks],
    bakedHotkeys: [binding],
    bake(this: { bakedHotkeys: unknown[] }) {
      this.bakedHotkeys = [{ key: "K", modifiers: "Ctrl" }];
    },
  };
  const ctrlK = { ...ctrlL, key: "k", keyCode: 75 };
  assert.equal(winner(manager, ctrlK), tasks);
  assert.equal(winner(manager), null);
  manager.bake = () => {
    manager.bakedHotkeys = [];
    manager.bakedIds = [];
  };
  assert.equal(winner(manager, ctrlK), null);
});

test("missing manager, bake, command registry or baked arrays give no winner", () => {
  assert.equal(winner(), null);
  assert.equal(winner(baked), null);
  assert.equal(winner({ bake() {}, bakedIds: [tasks] }), null);
  assert.equal(winner({ bake() {}, bakedHotkeys: [binding] }), null);
  const app = { hotkeyManager: { ...baked, bake() {} } } as unknown as App;
  assert.equal(winningCommandId(app, ctrlL), null);
});

test("an unavailable Keymap.isMatch gives no winner", (t) => {
  const manager = { ...baked, bake() {} };
  assert.equal(winner(manager), tasks);
  const keymap: Partial<typeof Keymap> = Keymap;
  const original = Keymap.isMatch;
  t.after(() => {
    keymap.isMatch = original;
  });
  delete keymap.isMatch;
  assert.equal(winner(manager), null);
});
