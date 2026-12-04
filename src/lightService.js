import { deriveLocalItems, diffLocalItems } from "./light.js";
import { exploredDescriptors } from "./explored.js";

// Keeps this client's native LIGHT/WALL items equal to what the shared markers describe. The SDK sits behind the injected functions.
export function createLightService({ readShared, readLocal, readExplored = async () => null, readVision = async () => [], getGrid, canEdit, local, warn }) {
  let queue = Promise.resolve();
  let reported = "";

  // Warn about each distinct set of broken markers once, not on every scene change.
  function reportInvalid(ids) {
    const key = ids.join();
    if (key === reported) return;
    reported = key;
    if (ids.length) warn(ids);
  }

  async function run() {
    const [shared, current, grid, doorHandles, explored] = await Promise.all([readShared(), readLocal(), getGrid(), canEdit(), readExplored()]);
    const vision = await readVision(shared, grid);
    const derived = deriveLocalItems(shared, grid, { doorHandles });
    const { invalid } = derived;
    const items = [...derived.items, ...vision, ...(explored?.enabled ? exploredDescriptors(explored.points, grid) : [])];
    reportInvalid(invalid);
    const { add, update, remove } = diffLocalItems(current, items);
    if (remove.length) await local.remove(remove);
    if (update.length) await local.update(update);
    if (add.length) await local.add(add);
  }

  // Scene changes arrive faster than the host answers: one pass at a time, and a failed pass never blocks the next.
  return { sync: () => (queue = queue.then(run).catch((error) => console.error("[light] sync failed", error))) };
}
