// Pure contract between the doors panel (an iframe) and the scene code: limits and commands.
export const LIMITS = Object.freeze({
  similarity: { min: 0.5, max: 0.99, step: 0.02, initial: 0.8 }, // how alike a door must be to the sample (correlation)
});
export const STATE_CHANNEL = "owldnd/color/state";
export const COMMAND_CHANNEL = "owldnd/color/command";
export const REQUEST_CHANNEL = "owldnd/color/request";

const PLAIN = ["clear", "restore", "search", "createDoors"];
const MODES = ["door", "remove"];
const DOOR_KINDS = ["door", "window"];

const fit = (value, { min, max, step }) => Number(Math.min(max, Math.max(min, Math.round(value / step) * step)).toFixed(4));

export function normalizeCommand(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (PLAIN.includes(raw.type)) return { type: raw.type };
  if (raw.type === "mode") return MODES.includes(raw.mode) ? { type: "mode", mode: raw.mode } : null;
  if (raw.type === "doorKind") return DOOR_KINDS.includes(raw.kind) ? { type: "doorKind", kind: raw.kind } : null;
  if (raw.type === "set" && Object.hasOwn(LIMITS, raw.key) && Number.isFinite(raw.value)) return { type: "set", key: raw.key, value: fit(raw.value, LIMITS[raw.key]) };
  return null;
}
