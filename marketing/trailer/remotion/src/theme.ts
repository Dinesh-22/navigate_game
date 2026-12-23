import { loadFont } from "@remotion/fonts";
import { staticFile } from "remotion";

/** Palette and typefaces are the game's own, from src/app/globals.css. */
export const INK = "#f9ebd8", AMBER = "#f4ab72", ASPHALT = "#0f0e0c", MUTED = "#d3c2ae";
export const DISPLAY = "'Barlow Condensed', 'Arial Narrow', sans-serif", TAMIL = "'Noto Sans Tamil', sans-serif";

export const fonts = Promise.all([
  ...["600", "700", "800"].map(weight => loadFont({ family: "Barlow Condensed", url: staticFile(`fonts/barlow-condensed-latin-${weight}-normal.woff2`), weight })),
  loadFont({ family: "Noto Sans Tamil", url: staticFile("fonts/noto-sans-tamil-tamil-700-normal.woff2"), weight: "700" }),
]);
