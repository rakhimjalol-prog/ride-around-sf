// curl -fsSL 'https://data.sf.gov/resource/3t7b-gebn.geojson?$limit=50000' -o /tmp/speeds.geojson
// node tools/speed-limits.mjs /tmp/speeds.geojson
// DataSF, Speed Limits per Street Segment. Retain only ordinary limits in
// the playable area, excluding unknown values and legislative proposals.
import { readFileSync, writeFileSync } from 'node:fs';
const { origin, k } = JSON.parse(readFileSync('public/world/index.json'));
const streets = {};
const types = { ST: 'Street', AVE: 'Avenue', BLVD: 'Boulevard', CT: 'Court', DR: 'Drive', WAY: 'Way', RD: 'Road', LN: 'Lane', PL: 'Place', TER: 'Terrace', HWY: 'Highway', ALY: 'Alley', TUNL: 'Tunnel' };
for (const { geometry, properties: p } of JSON.parse(readFileSync(process.argv[2])).features) {
  const limit = +p.speedlimit;
  if (!geometry || !p.street || ![15,20,25,30,35,40,45].includes(limit) || p.status === 'L') continue;
  const name = [p.street.replace(/^0(?=\d)/, ''), types[p.st_type] ?? p.st_type].filter(Boolean).join(' ').toUpperCase();
  for (const line of geometry.coordinates) {
    const points = line.map(([lon, lat]) => [Math.round((lon-origin[0])*k[0]), Math.round((origin[1]-lat)*k[1])]);
    if (!points.some(([x,z]) => x > -4400 && x < 4650 && z > -6960 && z < -200)) continue;
    (streets[name] ??= []).push([limit, ...points.flat()]);
  }
}
writeFileSync('src/features/journey/limits.json', JSON.stringify(streets) + '\n');
console.log(Object.keys(streets).length, 'streets,', Object.values(streets).flat().length, 'segments');
