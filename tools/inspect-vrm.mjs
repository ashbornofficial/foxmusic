// Prints materials / textures of a .vrm so recolouring can target the right ones.
// Usage: node tools/inspect-vrm.mjs <file.vrm>
import fs from 'node:fs';

const buf = fs.readFileSync(process.argv[2]);
const jsonLen = buf.readUInt32LE(12);
const json = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
const vrm = json.extensions?.VRM;
console.log('meta:', vrm?.meta?.title, '| license:', vrm?.meta?.licenseName, '| other:', vrm?.meta?.otherLicenseUrl);
console.log('images:', json.images?.map((im, i) => `${i}:${im.name || ''}:${im.mimeType}`).join(' ; '));
const props = vrm?.materialProperties || [];
json.materials.forEach((m, i) => {
  const p = props[i] || {};
  const tex = p.textureProperties || {};
  const col = p.vectorProperties || {};
  console.log(i, m.name, '| shader', p.shader, '| main', tex._MainTex, 'shade', tex._ShadeTexture, '| color', JSON.stringify(col._Color), 'shadeColor', JSON.stringify(col._ShadeColor));
});
console.log('textures:', json.textures?.map((t, i) => `${i}->img${t.source}`).join(' '));
