// Downloads the raw OpenStreetMap data for the PSTU campus.
// Usage: node tools/fetch-osm.mjs   (then: node tools/build-map.mjs)
import { writeFileSync } from 'node:fs';

const BBOX = '22.4620,90.3795,22.4685,90.3908'; // south,west,north,east
const query = `[out:json][timeout:60];
(
  way(${BBOX})[~"^(building|highway|natural|water|leisure|landuse|amenity|barrier|waterway)$"~"."];
  relation(${BBOX})[~"^(building|natural|leisure|landuse|amenity)$"~"."];
  node(${BBOX})[~"^(name|barrier|natural)$"~"."];
);
out geom;`;

const servers = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

for (const url of servers) {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'User-Agent': 'osm-map-builder/1.0' },
      body: new URLSearchParams({ data: query }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (!json.elements?.length) throw new Error('empty result');
    writeFileSync(new URL('./data/osm-raw.json', import.meta.url), JSON.stringify(json, null, 1));
    console.log(`Saved ${json.elements.length} elements from ${url}`);
    process.exit(0);
  } catch (e) {
    console.warn(`${url}: ${e.message}`);
  }
}
process.exit(1);
