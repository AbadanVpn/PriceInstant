// Rasterizes the price table SVG (built in Worker.js) to PNG
// with resvg-wasm, so every channel message can be followed
// by a downloadable image file of the same prices.

import { Resvg, initWasm } from "@resvg/resvg-wasm";
import wasm from "@resvg/resvg-wasm/index_bg.wasm";

import { buildPriceImageSvg } from "../Worker.js";
import { KUFI_BOLD, KUFI_REGULAR, DEJAVU_BOLD } from "./fonts.js";

let ready = null;

function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
}

const fontBuffers = [
  base64ToBytes(KUFI_BOLD),
  base64ToBytes(KUFI_REGULAR),
  base64ToBytes(DEJAVU_BOLD),
];

export async function renderPricePng(data, channel) {
  if (!ready) {
    ready = initWasm(wasm);
  }

  await ready;

  const svg = buildPriceImageSvg(data, channel);

  const resvg = new Resvg(svg, {
    font: {
      fontBuffers,
      defaultFontFamily: "Noto Kufi Arabic",
    },
  });

  return resvg.render().asPng();
}
