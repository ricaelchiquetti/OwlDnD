import { createIdbList } from "./idbList.js";

const bestiary = createIdbList("owldnd.codex", "bestiary", "monsters");
export const loadMonsters = bestiary.load;
export const saveMonsters = bestiary.save;
