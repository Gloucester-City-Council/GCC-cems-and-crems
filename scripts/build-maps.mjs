// Builds the two map images from the OpenStreetMap tiles in osm-tiles/.
//
// Run once, and again only if the tiles or a site's position change:
//   npm install --no-save sharp && node scripts/build-maps.mjs
// (sharp is left out of package.json so the GitHub workflow does not have to install it.)
//
// - Tiles are OpenStreetMap's standard tiles at zoom 16, named <prefix>_<x>_<y>.png, in osm-tiles/crem/
//   and osm-tiles/old/. Keep them local: osm-tiles/ is in .gitignore, because the site publishes
//   everything on the branch and the tile usage policy does not allow redistributing tiles.
// - Each site's position comes from metadata.config.json, the same position as in the
//   structured data, so the marker and the metadata always agree.
// - Each image carries the credit OpenStreetMap's licence requires, and the page shows it
//   again under the image with a link to https://www.openstreetmap.org/copyright.

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'metadata.config.json'), 'utf8'));
const ZOOM = 16;
const TILE = 256;
// A wide map for larger screens, and a tighter crop for phones so the label stays readable.
const SIZES = [{ suffix: '', W: 1000, H: 500 }, { suffix: '-small', W: 600, H: 400 }];
const INK = '#1c2b23';

const MAPS = [
  { place: 'coney-hill', dir: 'osm-tiles/crem', prefix: 'crem', label: 'Gloucester Crematorium', out: 'img/map-coney-hill.webp' },
  { place: 'old-cemetery', dir: 'osm-tiles/old', prefix: 'old', label: 'Gloucester Old Cemetery', out: 'img/map-old-cemetery.webp' },
];

const toTile = (lat, lon) => {
  const n = 2 ** ZOOM, r = (lat * Math.PI) / 180;
  return { x: ((lon + 180) / 360) * n, y: ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n };
};
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

for (const m of MAPS) for (const { suffix, W, H } of SIZES) {
  const geo = CFG.places.find((p) => p.key === m.place)?.geo;
  if (!geo) throw new Error(`No position for ${m.place} in metadata.config.json`);
  const files = fs.readdirSync(path.join(ROOT, m.dir)).filter((f) => f.startsWith(m.prefix + '_') && f.endsWith('.png'));
  const xy = files.map((f) => f.slice(m.prefix.length + 1, -4).split('_').map(Number));
  const x0 = Math.min(...xy.map((p) => p[0])), x1 = Math.max(...xy.map((p) => p[0]));
  const y0 = Math.min(...xy.map((p) => p[1])), y1 = Math.max(...xy.map((p) => p[1]));
  const cols = x1 - x0 + 1, rows = y1 - y0 + 1;
  if (files.length !== cols * rows) throw new Error(`${m.dir}: expected ${cols * rows} tiles in a full grid, found ${files.length}`);

  // Stitch, then crop W x H centred on the site, kept inside the tiles.
  const stitched = await sharp({ create: { width: cols * TILE, height: rows * TILE, channels: 3, background: '#ffffff' } })
    .composite(xy.map(([x, y]) => ({ input: path.join(ROOT, m.dir, `${m.prefix}_${x}_${y}.png`), left: (x - x0) * TILE, top: (y - y0) * TILE })))
    .png().toBuffer();
  const t = toTile(geo.latitude, geo.longitude);
  const px = (t.x - x0) * TILE, py = (t.y - y0) * TILE;
  if (px < 0 || py < 0 || px > cols * TILE || py > rows * TILE) throw new Error(`${m.place}: position is outside the tiles in ${m.dir}`);
  const left = Math.round(Math.min(Math.max(px - W / 2, 0), cols * TILE - W));
  const top = Math.round(Math.min(Math.max(py - H / 2, 0), rows * TILE - H));
  const mx = px - left, my = py - top;
  if (mx < 60 || my < 110 || mx > W - 60 || my > H - 40) throw new Error(`${m.place}: the marker is too close to the edge of the map; add tiles on that side`);

  // Marker: a pin whose point is on the site, and a label with the site's own name.
  const labelW = Math.round(m.label.length * 11.2 + 28);
  // Label to the right of the pin, else to the left, else centred above it.
  let lx = mx + 22, ly = my - 74;
  if (lx + labelW > W - 12) lx = mx - 22 - labelW;
  if (lx < 12) { lx = Math.max(12, Math.min(mx - labelW / 2, W - 12 - labelW)); ly = my - 96; }
  const credit = '© OpenStreetMap contributors';
  const creditW = Math.round(credit.length * 7.6 + 16);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <rect x="${lx}" y="${ly}" width="${labelW}" height="36" rx="4" fill="#ffffff" stroke="${INK}" stroke-width="1.5"/>
  <text x="${lx + labelW / 2}" y="${ly + 24}" font-family="Open Sans, DejaVu Sans, sans-serif" font-size="19" font-weight="600" fill="${INK}" text-anchor="middle">${esc(m.label)}</text>
  <g transform="translate(${mx.toFixed(1)} ${my.toFixed(1)})">
    <path d="M0 0 C-4 -12 -16 -21 -16 -33 A16 16 0 1 1 16 -33 C16 -21 4 -12 0 0 Z" fill="${INK}" stroke="#ffffff" stroke-width="3"/>
    <circle cx="0" cy="-33" r="6" fill="#ffffff"/>
  </g>
  <rect x="${W - creditW}" y="${H - 22}" width="${creditW}" height="22" fill="#ffffff" fill-opacity="0.85"/>
  <text x="${W - 8}" y="${H - 6}" font-family="Open Sans, DejaVu Sans, sans-serif" font-size="13" fill="#333333" text-anchor="end">${esc(credit)}</text>
</svg>`;
  const out = m.out.replace(/\.webp$/, suffix + '.webp');
  await sharp(stitched).extract({ left, top, width: W, height: H }).composite([{ input: Buffer.from(svg) }]).webp({ quality: 80 }).toFile(path.join(ROOT, out));
  console.log(`${out}: ${W}x${H}, marker at ${Math.round(mx)},${Math.round(my)}, ${fs.statSync(path.join(ROOT, out)).size} bytes`);
}
