import { createIdbList } from "./idbList.js";

// Only map metadata is kept (no images).
const maps = createIdbList("owldnd.codex.maps", "maps", "maps");
export const loadMaps = maps.load;
export const saveMaps = maps.save;
