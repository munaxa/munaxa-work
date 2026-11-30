// Photographs the rendered preview pages served on localhost:8080, then prints each image as
// base64 between markers so it can be read back from the job log.
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const OUT = process.argv[2];
mkdirSync(OUT, { recursive: true });
const DESKTOP = ['admin-home-en', 'admin-home-ar', 'attendance-en', 'attendance-days-en', 'profile-en', 'profile-leave-en'];
const PHONE = ['me/employee-home-en', 'me/employee-home-ar'];

const browser = await chromium.launch();
const shots = [];
const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
for (const name of DESKTOP) {
  await desktop.goto(`http://localhost:8080/${name}.html`, { waitUntil: 'networkidle' });
  const file = `${OUT}/${name}.jpg`;
  await desktop.screenshot({ path: file, fullPage: true, type: 'jpeg', quality: 85 });
  shots.push(file);
}
const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
for (const name of PHONE) {
  await phone.goto(`http://localhost:8080/${name}.html`, { waitUntil: 'networkidle' });
  const file = `${OUT}/${name.replace('/', '-')}.jpg`;
  await phone.screenshot({ path: file, fullPage: true, type: 'jpeg', quality: 85 });
  shots.push(file);
}
await browser.close();
for (const file of shots) {
  const data = readFileSync(file).toString('base64');
  console.log(`===BEGIN ${file.split('/').pop()}===`);
  for (let i = 0; i < data.length; i += 8000) console.log(data.slice(i, i + 8000));
  console.log(`===END===`);
}
