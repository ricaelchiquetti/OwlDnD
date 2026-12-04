// The colour-walls panel popover. The API cannot move a popover, so moving = open it in the other slot at the new spot, then close the old one
// (the panel keeps no state of its own: it asks the scene code for it on load).
import OBR from "@owlbear-rodeo/sdk";
import { assetUrl } from "./assetUrl.js";

const SIZE = { width: 320, height: 720 };
const DEFAULT_SPOT = { left: 72, top: 90 };
const SPOT_KEY = "owldnd.colorPanelSpot";
const OTHER_SLOT = { a: "b", b: "a" };

export const panelId = (slot) => `owldnd/color-panel/${slot}`;
export const otherSlot = (slot) => OTHER_SLOT[slot];

export function savedSpot() {
  try {
    const { left, top } = JSON.parse(localStorage.getItem(SPOT_KEY));
    return Number.isFinite(left) && Number.isFinite(top) ? { left, top } : DEFAULT_SPOT;
  } catch {
    return DEFAULT_SPOT;
  }
}

export const showPanel = (slot, spot) => {
  localStorage.setItem(SPOT_KEY, JSON.stringify(spot));
  return OBR.popover.open({
    id: panelId(slot),
    url: assetUrl(`color.html?slot=${slot}&l=${spot.left}&t=${spot.top}`),
    ...SIZE,
    hidePaper: true,
    anchorReference: "POSITION",
    anchorPosition: spot,
    anchorOrigin: { horizontal: "LEFT", vertical: "TOP" },
    transformOrigin: { horizontal: "LEFT", vertical: "TOP" },
    disableClickAway: true,
    marginThreshold: 0,
  });
};

export const closePanels = () => Promise.all(Object.keys(OTHER_SLOT).map((slot) => OBR.popover.close(panelId(slot))));
