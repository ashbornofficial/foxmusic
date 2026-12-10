// Prepares dist/ for the Android web view (run after `vite build`).
import { existsSync, rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!existsSync(resolve(root, 'dist'))) throw new Error('dist/ not found - run "vite build" first');
// The desktop-only mini-player window page is not needed on a phone.
rmSync(resolve(root, 'dist', 'compact.html'), { force: true });
rmSync(resolve(root, 'dist', 'mobile'), { recursive: true, force: true });
console.log('dist/ ready for Android');