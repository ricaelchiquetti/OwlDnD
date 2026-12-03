import { createIdbList } from "./idbList.js";

const catalog = createIdbList("owldnd.codex.items", "items", "items");
export const loadItemCatalog = catalog.load;
export const saveItemCatalog = catalog.save;
