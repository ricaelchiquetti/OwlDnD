import { describe, it, expect, vi, beforeEach } from "vitest";

// A fake Owlbear room (metadata + listeners) and a fake Supabase REST API, so the store's database logic runs for real.
const obr = vi.hoisted(() => {
  const state = { metadata: {}, listeners: [], role: "GM" };
  const api = {
    isAvailable: true,
    onReady: (callback) => callback(),
    player: { getId: async () => "p1", getRole: async () => state.role, getName: async () => "Ana" },
    party: { getPlayers: async () => [], onChange: () => {} },
    scene: { isReady: async () => false, onReadyChange: () => {}, onMetadataChange: () => {}, getMetadata: async () => ({}) },
    notification: { show: vi.fn() },
    room: {
      id: "room-1",
      getMetadata: async () => ({ ...state.metadata }),
      setMetadata: vi.fn(async (patch) => {
        Object.entries(patch).forEach(([key, value]) => (value === undefined ? delete state.metadata[key] : (state.metadata[key] = value)));
        state.listeners.forEach((listener) => listener({ ...state.metadata }));
      }),
      onMetadataChange: (listener) => state.listeners.push(listener),
    },
  };
  return { state, api };
});
vi.mock("@owlbear-rodeo/sdk", () => ({ default: obr.api }));

const CONFIG = { url: "https://abc.supabase.co", anonKey: "sb_publishable_x" };
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

// Supabase REST stand-in; `failing` makes every call fail like a paused project.
function fakeSupabase() {
  const rows = new Map();
  const server = { rows, failing: false, calls: [] };
  globalThis.fetch = async (url, { method = "GET", body } = {}) => {
    const { searchParams } = new URL(url);
    server.calls.push(method);
    const respond = (data, status = 200) => ({ ok: status < 300, status, json: async () => data });
    if (server.failing) return respond({}, 503);
    const eq = (column) => searchParams.get(column)?.replace(/^eq\./, "");
    if (method === "POST") {
      const row = JSON.parse(body);
      rows.set(`${row.room_id}/${row.id}`, row);
      return respond([row], 201);
    }
    if (method === "DELETE") {
      rows.delete(`${eq("room_id")}/${eq("id")}`);
      return respond([]);
    }
    const id = eq("id");
    return respond([...rows.values()].filter((r) => r.room_id === eq("room_id") && (!id || r.id === id)).map(({ id: rowId, data }) => ({ id: rowId, data })));
  };
  return server;
}

async function openStore(metadata) {
  obr.state.metadata = metadata;
  obr.state.listeners = [];
  vi.resetModules();
  const store = await import("./store.js");
  store.init();
  await settle();
  return store;
}

const ENTRY = { id: "s1", kind: 1, title: "Ana", owner: "p1", visibility: 1, players: [] };
const withDb = (extra = {}) => ({ "owldnd/db": CONFIG, "owldnd/journal": { items: [ENTRY] }, ...extra });

beforeEach(() => {
  obr.state.role = "GM";
  obr.api.notification.show.mockClear();
  obr.api.room.setMetadata.mockClear();
});

describe("without a configured database", () => {
  it("keeps sheets in the room metadata as before", async () => {
    fakeSupabase();
    const store = await openStore({ "owldnd/journal": { items: [ENTRY] }, "owldnd/sheet/s1": { name: "Ana" } });
    expect(store.dbState.value.mode).toBe("metadata");
    expect(store.sheets.value.s1).toEqual({ name: "Ana" });
    await store.saveSheet("s1", { name: "Ana 2" });
    expect(obr.state.metadata["owldnd/sheet/s1"]).toEqual({ name: "Ana 2" });
  });
});

describe("with a configured database", () => {
  it("CA1 loads the sheets of the current room from the database", async () => {
    const server = fakeSupabase();
    server.rows.set("room-1/s1", { room_id: "room-1", id: "s1", data: { name: "Ana" } });
    server.rows.set("other/s9", { room_id: "other", id: "s9", data: { name: "Zed" } });
    const store = await openStore(withDb());
    expect(store.dbState.value).toEqual({ mode: "database", error: null });
    expect(store.sheets.value).toEqual({ s1: { name: "Ana" } });
  });

  it("CA3 saving writes only that sheet to the database and leaves a revision marker in the room", async () => {
    const server = fakeSupabase();
    const store = await openStore(withDb());
    await store.saveSheet("s1", { name: "Ana" });
    expect(server.rows.get("room-1/s1").data).toEqual({ name: "Ana" });
    expect(obr.state.metadata["owldnd/rev/s1"]).toEqual(expect.any(Number));
    expect(obr.state.metadata["owldnd/sheet/s1"]).toBeUndefined();
  });

  it("CA4 a changed marker makes the client reload just that sheet", async () => {
    const server = fakeSupabase();
    const store = await openStore(withDb());
    server.rows.set("room-1/s1", { room_id: "room-1", id: "s1", data: { name: "From another player" } });
    await obr.api.room.setMetadata({ "owldnd/rev/s1": 123 });
    await settle();
    expect(store.sheets.value.s1).toEqual({ name: "From another player" });
  });

  it("CA4 the client's own save does not trigger a reload of its own sheet", async () => {
    const server = fakeSupabase();
    const store = await openStore(withDb());
    const before = server.calls.length;
    await store.saveSheet("s1", { name: "Ana" });
    await settle();
    expect(server.calls.slice(before)).toEqual(["POST"]);
  });
});

describe("migration from the room metadata", () => {
  it("CA9 the GM copies the legacy sheets to the database and only then removes them from the room", async () => {
    const server = fakeSupabase();
    const store = await openStore(withDb({ "owldnd/sheet/s1": { name: "Legacy" } }));
    expect(server.rows.get("room-1/s1").data).toEqual({ name: "Legacy" });
    expect(obr.state.metadata["owldnd/sheet/s1"]).toBeUndefined();
    expect(obr.state.metadata["owldnd/rev/s1"]).toEqual(expect.any(Number));
    expect(store.sheets.value.s1).toEqual({ name: "Legacy" });
  });

  it("CA9 a sheet the database already has is not overwritten by the legacy copy", async () => {
    const server = fakeSupabase();
    server.rows.set("room-1/s1", { room_id: "room-1", id: "s1", data: { name: "Newer" } });
    await openStore(withDb({ "owldnd/sheet/s1": { name: "Legacy" } }));
    expect(server.rows.get("room-1/s1").data).toEqual({ name: "Newer" });
  });

  it("CA9 if the upload fails nothing is removed from the room", async () => {
    const server = fakeSupabase();
    server.failing = true;
    const store = await openStore(withDb({ "owldnd/sheet/s1": { name: "Legacy" } }));
    expect(obr.state.metadata["owldnd/sheet/s1"]).toEqual({ name: "Legacy" });
    expect(store.sheets.value.s1).toEqual({ name: "Legacy" });
    expect(store.dbState.value.error).toBe("unavailable");
  });

  it("CA9 a player never migrates", async () => {
    obr.state.role = "PLAYER";
    const server = fakeSupabase();
    await openStore(withDb({ "owldnd/sheet/s1": { name: "Legacy" } }));
    expect(server.rows.size).toBe(0);
    expect(obr.state.metadata["owldnd/sheet/s1"]).toEqual({ name: "Legacy" });
  });
});

describe("database failures", () => {
  it("CA8/CA12 a failed save keeps the edit on screen, shows the error, and retry saves it", async () => {
    const server = fakeSupabase();
    const store = await openStore(withDb());
    server.failing = true;
    await expect(store.saveSheet("s1", { name: "Edited" })).rejects.toThrow();
    expect(store.sheets.value.s1).toEqual({ name: "Edited" });
    expect(store.dbState.value.error).toBe("unavailable");
    expect(obr.api.notification.show).toHaveBeenCalled();

    server.failing = false;
    await store.retryDb();
    expect(server.rows.get("room-1/s1").data).toEqual({ name: "Edited" });
    expect(store.sheets.value.s1).toEqual({ name: "Edited" });
    expect(store.dbState.value.error).toBeNull();
  });

  it("CA7 deleting removes the sheet row and the journal entry", async () => {
    const server = fakeSupabase();
    const store = await openStore(withDb());
    await store.saveSheet("s1", { name: "Ana" });
    await store.deleteItem("s1");
    expect(server.rows.size).toBe(0);
    expect(store.items.value).toEqual([]);
    expect(obr.state.metadata["owldnd/rev/s1"]).toBeUndefined();
  });

  it("CA7 if the database refuses, the journal entry stays and nothing is left orphaned", async () => {
    const server = fakeSupabase();
    const store = await openStore(withDb());
    await store.saveSheet("s1", { name: "Ana" });
    server.failing = true;
    await expect(store.deleteItem("s1")).rejects.toThrow();
    expect(store.items.value).toHaveLength(1);
    expect(obr.state.metadata["owldnd/journal"].items).toHaveLength(1);
    expect(store.sheets.value.s1).toEqual({ name: "Ana" });
  });
});

describe("configuration changes", () => {
  it("CA15 saving a config in the room switches every client to the database without a reload", async () => {
    const server = fakeSupabase();
    server.rows.set("room-1/s1", { room_id: "room-1", id: "s1", data: { name: "In the db" } });
    const store = await openStore({ "owldnd/journal": { items: [ENTRY] } });
    expect(store.dbState.value.mode).toBe("metadata");
    await obr.api.room.setMetadata({ "owldnd/db": CONFIG });
    await settle();
    expect(store.dbState.value.mode).toBe("database");
    expect(store.sheets.value.s1).toEqual({ name: "In the db" });
  });

  it("CA16 a secret key saved in the room is ignored", async () => {
    const server = fakeSupabase();
    const store = await openStore({ ...withDb(), "owldnd/db": { ...CONFIG, anonKey: "sb_secret_x" } });
    expect(store.dbState.value.mode).toBe("metadata");
    expect(server.calls).toEqual([]);
  });
});
