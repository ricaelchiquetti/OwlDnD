import { describe, it, expect, vi } from "vitest";
import { createSheetActions } from "./sheetActions.js";
import { t } from "./i18n.js";
import { normalizeSheet, initiative } from "./sheet.js";
import { normalizeNpc, npcModifier } from "./npc.js";

const CHARACTER = { id: "c1", kind: 1, title: "Ana" };
const NPC = { id: "n1", kind: 3, title: "Orc" };
const ROLL = { message: { character: "Ana", label: "Initiative", check: { total: 14, rolls: [12], modifier: 2 } } };

// Fakes only: no Owlbear SDK, no Vue.
function setup({ item = CHARACTER, sheet = normalizeSheet({}), editable = true, ...over } = {}) {
  const deps = {
    itemId: item.id,
    tokenId: "tok1",
    getItem: () => item,
    getSheet: () => sheet,
    canEdit: () => editable,
    getItems: () => [item, { id: "other", title: "Zed" }],
    sendSheetRoll: vi.fn(async () => ROLL),
    sendFeature: vi.fn(async () => ({ ok: true })),
    saveSheet: vi.fn(async () => {}),
    saveItems: vi.fn(async () => {}),
    initiativeTokens: vi.fn(async () => ["token"]),
    setInitiative: vi.fn(async () => {}),
    openTracker: vi.fn(async () => {}),
    notify: vi.fn(),
    ...over,
  };
  return { deps, actions: createSheetActions(deps) };
}

describe("rollFromSheet", () => {
  it("CA1 sends the spec with the character name and notifies a summary", async () => {
    const { deps, actions } = setup();
    await actions.rollFromSheet({ label: "Athletics", modifier: 3 });
    expect(deps.sendSheetRoll).toHaveBeenCalledWith({ label: "Athletics", modifier: 3, character: "Ana" });
    expect(deps.notify).toHaveBeenCalledWith(expect.stringContaining("Ana: Initiative"));
  });

  it("CA2 a refused roll notifies the chat error and stops", async () => {
    const { deps, actions } = setup({ sendSheetRoll: vi.fn(async () => ({ error: "noScene" })) });
    await actions.rollFromSheet({ label: "x" });
    expect(deps.notify).toHaveBeenCalledTimes(1);
    expect(deps.notify).toHaveBeenCalledWith(t("chat.noScene"), "ERROR");
  });
});

describe("printFeature", () => {
  it("CA3 success notifies featureSent", async () => {
    const { deps, actions } = setup();
    await actions.printFeature({ name: "Rage" });
    expect(deps.sendFeature).toHaveBeenCalledWith({ name: "Rage", character: "Ana" });
    expect(deps.notify).toHaveBeenCalledWith(t("chat.featureSent"), "DEFAULT");
  });

  it("CA3 a chat error is a warning", async () => {
    const { deps, actions } = setup({ sendFeature: vi.fn(async () => ({ error: "noScene" })) });
    await actions.printFeature({ name: "Rage" });
    expect(deps.notify).toHaveBeenCalledWith(t("chat.noScene"), "WARNING");
  });
});

describe("rollInitiative", () => {
  it("CA4 without a token it warns and does not roll", async () => {
    const { deps, actions } = setup({ initiativeTokens: vi.fn(async () => []) });
    await actions.rollInitiative("normal");
    expect(deps.notify).toHaveBeenCalledWith(t("initiative.noToken"), "WARNING");
    expect(deps.sendSheetRoll).not.toHaveBeenCalled();
  });

  it("CA5 a character rolls with its initiative bonus, stores it and opens the tracker", async () => {
    const sheet = normalizeSheet({});
    const { deps, actions } = setup({ sheet });
    await actions.rollInitiative("advantage");
    const bonus = initiative(sheet);
    expect(deps.initiativeTokens).toHaveBeenCalledWith("c1", "tok1");
    expect(deps.sendSheetRoll).toHaveBeenCalledWith({ label: t("sheet.initiative"), modifier: bonus, mode: "advantage", character: "Ana" });
    expect(deps.setInitiative).toHaveBeenCalledWith(["token"], 14, bonus);
    expect(deps.openTracker).toHaveBeenCalled();
  });

  it("CA5 an NPC rolls with its DEX modifier", async () => {
    const sheet = normalizeNpc({});
    const { deps, actions } = setup({ item: NPC, sheet });
    await actions.rollInitiative("normal");
    expect(deps.setInitiative).toHaveBeenCalledWith(["token"], 14, npcModifier(sheet.abilities.dex));
  });

  it("CA6 a refused roll stores nothing and does not open the tracker", async () => {
    const { deps, actions } = setup({ sendSheetRoll: vi.fn(async () => ({ error: "noScene" })) });
    await actions.rollInitiative("normal");
    expect(deps.setInitiative).not.toHaveBeenCalled();
    expect(deps.openTracker).not.toHaveBeenCalled();
  });
});

describe("failures", () => {
  it.each(["rollFromSheet", "printFeature", "rollInitiative"])("CA7 %s never throws: it notifies initiative.failed", async (action) => {
    const boom = vi.fn(async () => Promise.reject(new Error("down")));
    const { deps, actions } = setup({ sendSheetRoll: boom, sendFeature: boom, initiativeTokens: boom });
    await expect(actions[action]({ label: "x" })).resolves.toBeUndefined();
    expect(deps.notify).toHaveBeenCalledWith(`${t("initiative.failed")}: down`, "ERROR");
  });
});

describe("updateSheet", () => {
  it("CA8 without permission it does not save", () => {
    const { deps, actions } = setup({ editable: false });
    actions.updateSheet("name", "X");
    expect(deps.saveSheet).not.toHaveBeenCalled();
  });

  it("CA8 a character is saved through setPath", () => {
    const { deps, actions } = setup();
    actions.updateSheet("name", "Bela");
    expect(deps.saveSheet).toHaveBeenCalledWith("c1", expect.objectContaining({ name: "Bela" }));
  });

  it("CA8 an NPC is saved through setNpcPath", () => {
    const { deps, actions } = setup({ item: NPC, sheet: normalizeNpc({}) });
    actions.updateSheet("name", "Boss");
    expect(deps.saveSheet).toHaveBeenCalledWith("n1", expect.objectContaining({ name: "Boss" }));
  });
});

describe("rename", () => {
  it.each(["", "   "])("CA9 ignores the blank title %j", (title) => {
    const { deps, actions } = setup();
    actions.rename(title);
    expect(deps.saveItems).not.toHaveBeenCalled();
  });

  it("CA9 trims and changes only the current item", () => {
    const { deps, actions } = setup();
    actions.rename("  Bela  ");
    expect(deps.saveItems).toHaveBeenCalledWith([{ ...CHARACTER, title: "Bela" }, { id: "other", title: "Zed" }]);
  });
});
