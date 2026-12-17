// Rasterizes the price table SVG (built in Worker.js) to PNG
// with resvg-wasm, so every channel message can be followed
// by a downloadable image file of the same prices.

import { Resvg, initWasm } from "@resvg/resvg-wasm";
import wasm from "@resvg/resvg-wasm/index_bg.wasm";

import { buildPriceImageSvg } from "../Worker.js";
import {
  VAZIR_EXTRABOLD,
  VAZIR_MEDIUM,
  DEJAVU_BOLD,
} from "./fonts.js";

let ready = null;

function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
}

// Only the weights the SVG actually needs: decoding and
// parsing fewer fonts keeps each invocation inside the
// Worker's CPU budget (exceededCpu was dropping images).
const fontBuffers = [
  base64ToBytes(VAZIR_EXTRABOLD),
  base64ToBytes(VAZIR_MEDIUM),
  base64ToBytes(DEJAVU_BOLD),
];

export async function renderPricePng(data, channel) {
  if (!ready) {
    ready = initWasm(wasm);
  }

  await ready;

  const svg = buildPriceImageSvg(data, channel);

  const resvg = new Resvg(svg, {
    // Render narrower than the 1080-wide SVG: rasterizing
    // and PNG-encoding fewer pixels is the biggest CPU saving,
    // and 760px is still crisp on phones.
    fitTo: { mode: "width", value: 760 },
    font: {
      fontBuffers,
      defaultFontFamily: "Vazirmatn",
    },
  });

  return resvg.render().asPng();
}
