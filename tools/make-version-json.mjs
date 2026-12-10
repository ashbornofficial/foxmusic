// Writes version.json for the website. The installed apps read this file to learn that a newer version exists.
// Usage: node tools/make-version-json.mjs "What is new 1|What is new 2" <site-folder> [<site-folder> ...]
// The version comes from package.json; the file names follow the ones used in the website's downloads folder.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const [notesArg = '', ...folders] = process.argv.slice(2);
const targets = folders.length ? folders : [path.join(process.env.USERPROFILE || '', 'Desktop', 'Fox-Music-Website')];

const v = pkg.version;
const site = 'https://foxmusic.in/';
const feed = {
  version: v,
  released: new Date().toISOString().slice(0, 10),
  notes: notesArg.split('|').map((s) => s.trim()).filter(Boolean).slice(0, 5),
  page: site + '#download',
  downloads: {
    windows: `${site}downloads/Fox-Music-${v}-Windows-x64.exe`,
    android: `${site}downloads/Fox-Music-${v}-Android.apk`,
    mac: '',
  },
};

for (const dir of targets) {
  if (!fs.existsSync(dir)) { console.error('missing folder: ' + dir); process.exitCode = 1; continue; }
  fs.writeFileSync(path.join(dir, 'version.json'), JSON.stringify(feed, null, 2) + '\n');
  console.log('version.json ' + v + ' -> ' + dir);
}
