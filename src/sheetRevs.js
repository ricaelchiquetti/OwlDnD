import { sheetKey } from "./journal.js";

// After saving a sheet the client writes a tiny marker (a timestamp) in the room metadata; the others see it change
// and reload just that sheet from the database. One key per sheet, so two people saving never overwrite each other's marker.
const REV_PREFIX = "owldnd/rev/";

export const revKey = (id) => `${REV_PREFIX}${id}`;

export const readRevs = (metadata) =>
  Object.fromEntries(Object.entries(metadata ?? {}).filter(([key]) => key.startsWith(REV_PREFIX)).map(([key, rev]) => [key.slice(REV_PREFIX.length), rev]));

export const staleSheetIds = (revs, seen) => Object.keys(revs).filter((id) => revs[id] !== seen[id]);

// Sheets still kept in the room metadata that the database does not have yet.
export const sheetsToMigrate = (legacy, inDatabase) => Object.fromEntries(Object.entries(legacy).filter(([id]) => !(id in inDatabase)));

export const legacySheetKeys = (ids) => Object.fromEntries(ids.map((id) => [sheetKey(id), undefined]));
