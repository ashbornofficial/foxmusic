// Recolours the CC0 VRoid "Sendagaya Shino" sample model into the companion look:
// pink hair, lavender-grey eyes, black dress & shoes.
// Source (CC0, modification allowed): https://opengameart.org/content/vroid-studio-cc0-models
// Usage: node tools/edit-vrm.mjs <"Sendagaya Shino.vrm"> <out.vrm>
import fs from 'node:fs';
import { PNG } from 'pngjs';

const [, , inFile, outFile] = process.argv;
const buf = fs.readFileSync(inFile);
const jsonLen = buf.readUInt32LE(12);
const json = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
const binStart = 20 + jsonLen + 8;
const binLen = buf.readUInt32LE(20 + jsonLen);
let bin = buf.slice(binStart, binStart + binLen);

const hexRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));

/** Decode image `idx`, remap every pixel through fn(r,g,b,a,x,y) -> [r,g,b] (alpha kept), store as a new bufferView. */
function recolorImage(idx, fn) {
  const im = json.images[idx];
  const bv = json.bufferViews[im.bufferView];
  const png = PNG.sync.read(bin.slice(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength));
  const { width: w, height: h, data } = png;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (data[i + 3] === 0) continue;
      const [r, g, b] = fn(data[i], data[i + 1], data[i + 2], data[i + 3], x / w, y / h);
      data[i] = clamp(r, 0, 255);
      data[i + 1] = clamp(g, 0, 255);
      data[i + 2] = clamp(b, 0, 255);
    }
  }
  const out = PNG.sync.write(png);
  const pad = (4 - (bin.length % 4)) % 4;
  const offset = bin.length + pad;
  bin = Buffer.concat([bin, Buffer.alloc(pad), out]);
  json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: out.length });
  im.bufferView = json.bufferViews.length - 1;
  console.log(`recoloured image ${idx} (${im.name}) ${w}x${h} -> ${(out.length / 1024).toFixed(0)}KB`);
}

const luma = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

const matProps = json.extensions.VRM.materialProperties;
const matIndex = (name) => json.materials.findIndex((m) => m.name.includes(name));
const imageOfMaterial = (name) => json.textures[matProps[matIndex(name)].textureProperties._MainTex].source;
const setColors = (name, color, shade) => {
  const i = matIndex(name);
  if (i < 0) throw new Error('material not found: ' + name);
  matProps[i].vectorProperties._Color = color;
  if (shade) matProps[i].vectorProperties._ShadeColor = shade;
  const pbr = json.materials[i].pbrMetallicRoughness;
  if (pbr) pbr.baseColorFactor = color;
};

// hair: this model tints a light texture with the material colour, so a pink colour is enough
setColors('HairBack_00_HAIR', [1.0, 0.56, 0.78, 1], [0.78, 0.36, 0.62, 1]);
setColors('Hair_00_HAIR_01', [1.0, 0.56, 0.78, 1], [0.78, 0.36, 0.62, 1]);
setColors('FaceBrow_00_FACE', [0.62, 0.3, 0.45, 1], [0.5, 0.22, 0.38, 1]);

// iris: warm -> lavender grey
{
  const dark = hexRgb('#3b3470');
  const light = hexRgb('#b9b3ee');
  recolorImage(imageOfMaterial('EyeIris_00_EYE'), (r, g, b) => mix(dark, light, clamp(luma(r, g, b) / 0.7)));
}

// outfit: black dress/skirt/shoes, purple accessory
setColors('Tops_01_CLOTH', [0.1, 0.085, 0.12, 1], [0.035, 0.03, 0.05, 1]);
setColors('Bottoms_01_CLOTH', [0.1, 0.085, 0.12, 1], [0.035, 0.03, 0.05, 1]);
setColors('Shoes_01_CLOTH', [0.07, 0.06, 0.09, 1], [0.03, 0.025, 0.04, 1]);
// bow: recolour its texture to gold\nrecolorImage(imageOfMaterial('Accessory_01_CLOTH'), (r, g, b) => mix(hexRgb('#7a5316'), hexRgb('#ffd98a'), clamp(luma(r, g, b) / 0.6)));
json.extensions.VRM.meta.title = 'Companion Girl (recoloured VRoid sample, CC0)';
// ---- write GLB ------------------------------------------------------------------------------------------------
json.buffers[0].byteLength = bin.length;
let js = Buffer.from(JSON.stringify(json), 'utf8');
js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
const padB = Buffer.alloc((4 - (bin.length % 4)) % 4);
const body = Buffer.concat([bin, padB]);
const head = Buffer.alloc(12);
head.write('glTF', 0);
head.writeUInt32LE(2, 4);
head.writeUInt32LE(12 + 8 + js.length + 8 + body.length, 8);
const jh = Buffer.alloc(8);
jh.writeUInt32LE(js.length, 0);
jh.write('JSON', 4);
const bh = Buffer.alloc(8);
bh.writeUInt32LE(body.length, 0);
bh.write('BIN\0', 4);
fs.writeFileSync(outFile, Buffer.concat([head, jh, js, bh, body]));
console.log('wrote', outFile, (fs.statSync(outFile).size / 1048576).toFixed(1) + 'MB');


