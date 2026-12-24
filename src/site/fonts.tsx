/**
 * Alegreya, served with the site so no page waits on another host. These are the
 * latin files Google Fonts serves; index.html preloads the roman one. Alegreya SC
 * is cut down to the letters of "Ala Arab", the only words set in it.
 * Licence: assets/fonts/OFL.txt.
 */
import roman from "./assets/fonts/alegreya.woff2";
import italic from "./assets/fonts/alegreya-italic.woff2";
import smallCaps from "./assets/fonts/alegreya-sc-name.woff2";

const face = (family: string, style: string, weight: string, src: string, range = "") =>
  `@font-face{font-family:"${family}";font-style:${style};font-weight:${weight};font-display:swap;src:url(${src}) format("woff2")${range && `;unicode-range:${range}`}}`;

/* In a <style>, because Bun inlines fonts named in bundled CSS as base64. */
const faces = [
  face("Alegreya", "normal", "400 600", roman),
  face("Alegreya", "italic", "400 500", italic),
  face("Alegreya SC", "normal", "500", smallCaps, "U+20,U+41,U+61,U+62,U+6C,U+72"),
].join("\n");

export function Fonts() {
  return (
    <style href="alegreya" precedence="default">
      {faces}
    </style>
  );
}
