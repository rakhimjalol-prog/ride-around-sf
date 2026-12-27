// Package only the playable tiles. Keep the horizon, terrain and bridge scenery
// in their original coordinate system so the opening flight can cross the bay.
import { cpSync, existsSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import assert from 'node:assert/strict';
import { editPacked, read } from './squeeze.mjs';

const json = file => JSON.parse(readFileSync(file, 'utf8'));
const write = (file, value) => writeFileSync(file, JSON.stringify(value));
const indices = (n, test) => Array.from({ length: n }, (_, i) => i).filter(test);
function select(data, keys, ids, stride = 1) {
  for (const key of keys) {
    const src = data[key], dst = new src.constructor(ids.length * stride);
    ids.forEach((id, i) => {
      assert((id + 1) * stride <= src.length, key);
      for (let j = 0; j < stride; j++) dst[i * stride + j] = src[id * stride + j];
    });
    data[key] = dst;
  }
}
function deltas(a, decode) {
  if (decode) for (let i = 1; i < a.length; i++) a[i] += a[i - 1];
  else for (let i = a.length - 1; i > 0; i--) a[i] -= a[i - 1];
}
function dictionary(ids, names, base = 0) {
  const used = new Set(ids), map = new Map(), out = [];
  names.forEach((name, i) => {
    if (used.has(i + base)) { map.set(i + base, out.length + base); out.push(name); }
  });
  for (let i = 0; i < ids.length; i++) if (ids[i] >= base) ids[i] = map.get(ids[i]);
  return out;
}

// Each tile has one or more (offset,count) pairs into parallel arrays.
function runs(data, keepTile, groups) {
  const out = [], selections = groups.map(() => []), stride = 2 + groups.length * 2;
  for (let k = 0; k < data.run.length; k += stride) {
    const tile = [data.run[k], data.run[k + 1]];
    if (!keepTile(tile)) continue;
    out.push(...tile);
    selections.forEach((ids, i) => {
      const start = data.run[k + 2 + 2*i], count = data.run[k + 3 + 2*i];
      out.push(ids.length, count);
      for (let j = 0; j < count; j++) ids.push(start + j);
    });
  }
  data.run = new data.run.constructor(out);
  groups.forEach((keys, i) => select(data, keys, selections[i]));
  return selections[0];
}

function destinations(dir, pack, inArea) {
  for (const name of ['finds', 'places']) {
    const file = join(dir, 'journey', name + '.json');
    write(file, json(file).filter(p => inArea(p.x, p.z, 1)));
  }
  // the stories in other languages (src/core/lang.ts), by English title: only those still here
  const kept = new Set(json(join(dir, 'journey/finds.json')).map(f => f.t));
  for (const lang of ['es', 'ru', 'ja', 'zh']) {
    const file = join(dir, 'journey', `finds.${lang}.json`);
    if (existsSync(file)) write(file, Object.fromEntries(Object.entries(json(file)).filter(([t]) => kept.has(t))));
  }
  const file = join(dir, 'journey/scooters.bin'), raw = readFileSync(file);
  const points = new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2);
  let count = 0;
  for (let k = 0; k < points.length; k += 2) {
    if (!inArea(points[k] / 4, points[k + 1] / 4, 1)) continue;
    points[count++] = points[k]; points[count++] = points[k + 1];
  }
  writeFileSync(file, raw.subarray(0, count * 2));

  const firms = pack('journey/firms'), f = firms.data;
  const ids = indices(f.x.length, i => inArea(f.x[i], f.z[i]));
  select(f, Object.keys(f), ids);
  firms.meta.names = ids.map(i => firms.meta.names[i]);
  firms.save();

  const search = pack('journey/search'), a = search.data, addresses = [], streets = [], counts = [];
  const fields = ['num', 'x', 'z'];
  for (const key of fields) deltas(a[key], true);
  let at = 0;
  a.n.forEach((n, i) => {
    const start = addresses.length;
    for (let j = 0; j < n; j++, at++) if (inArea(a.x[at], a.z[at])) addresses.push(at);
    if (start !== addresses.length) {
      streets.push(search.meta.streets[i]);
      counts.push(addresses.length - start);
    }
  });
  assert.equal(at, a.x.length);
  search.meta.streets = streets;
  a.n = new Uint16Array(counts);
  select(a, fields, addresses);
  for (const key of fields) deltas(a[key], false);
  const spots = indices(a.sx.length, i => inArea(a.sx[i], a.sz[i]));
  select(a, ['sx', 'sz', 'kind', 'size'], spots);
  search.meta.spots = spots.map(i => search.meta.spots[i]);
  search.save();
}

function scenery(pack, keepTile, inArea) {
  const far = pack('world/far'), things = pack('far/things'), t = things.data;
  assert.equal(far.data.x.length, t.wall.length);
  const ids = runs(far.data, keepTile, [['x', 'z', 'w', 'd', 'y', 'h', 'yaw', 'kind']]);
  select(t, ['wall', 'roof', 'glass'], ids);
  for (const k of ['cx', 'cz', 'cy']) deltas(t[k], true);
  select(t, ['cx', 'cz', 'cy', 'cr', 'ch', 'ck'], indices(t.cx.length, i => inArea(t.cx[i], t.cz[i])));
  for (const k of ['cx', 'cz', 'cy']) deltas(t[k], false);
  far.save(); things.save();

  const shops = pack('shops/shops'), a = shops.data;
  runs(a, keepTile, [Object.keys(a).filter(k => k !== 'run')]);
  shops.meta.names = dictionary(a.name, shops.meta.names, 1);
  shops.save();
}

// Keep whole roads crossing the boundary and the decks used in the panorama.
// Reindex signals, bridge profiles and bike lanes together with the street graph.
function streets(dir, pack, keepTile, inArea) {
  const graph = pack('world/graph'), g = graph.data, bridges = pack('bridges/bridges');
  const furniture = pack('furniture/city'), city = furniture.data;
  runs(city, keepTile, ['v_', 'w_', 'q_', 'n_'].map(prefix => Object.keys(city).filter(k => k.startsWith(prefix))));
  const keep = new Set(bridges.data.e_id), signals = [], nodes = new Set();
  for (let i = 0; i < city.run.length; i += 10) {
    const [x, z, start, n] = city.run.subarray(i, i + 4);
    if (!n) continue;
    // Bus stops reuse these two fields for route and stop numbers.
    const kinds = read(join(dir, 'world/tiles', x + '_' + z + '.bin')).a.p_kind[1];
    assert.equal(kinds.length, n);
    kinds.forEach((kind, j) => {
      if (kind > 1) return;
      signals.push(start + j);
      keep.add(city.v_edge[start + j]);
      nodes.add(city.v_node[start + j]);
    });
  }
  const edges = [], points = [];
  let at = 0;
  g.e_n.forEach((n, i) => {
    let include = keep.has(i) || (g.e_flag[i] & 2);
    for (let j = at; j < at + n && !include; j++) include = inArea(g.e_pts[2*j] / 10, g.e_pts[2*j+1] / 10, -64);
    if (include) {
      edges.push(i);
      nodes.add(g.e_ab[2*i]); nodes.add(g.e_ab[2*i+1]);
      for (let j = at; j < at + n; j++) points.push(j);
    }
    at += n;
  });
  assert.equal(at * 2, g.e_pts.length);
  const vertices = [...nodes].sort((a,b) => a-b);
  const remap = ids => {
    const map = new Map(ids.map((id, i) => [id, i]));
    return id => { assert(map.has(id), 'Missing graph reference ' + id); return map.get(id); };
  };
  const edge = remap(edges), node = remap(vertices);
  select(g, ['n_pos'], vertices, 2);
  select(g, ['n_ctl'], vertices);
  select(g, ['e_pts'], points, 2);
  select(g, ['e_ab', 'e_y'], edges, 2);
  select(g, Object.keys(g).filter(k => k.startsWith('e_') && !['e_pts','e_ab','e_y'].includes(k)), edges);
  g.e_ab = g.e_ab.map(node);
  graph.meta.names = dictionary(g.e_name, graph.meta.names);
  graph.meta.counts = [vertices.length, edges.length];
  graph.save();
  bridges.meta.edges = edges.length;
  bridges.data.e_id = bridges.data.e_id.map(edge);
  bridges.save();
  for (const i of signals) {
    city.v_edge[i] = edge(city.v_edge[i]);
    city.v_node[i] = node(city.v_node[i]);
  }
  furniture.save();

  const lanes = pack('guide/lanes'), a = lanes.data;
  deltas(a.e, true);
  const retained = new Set(edges);
  select(a, ['e','f','b'], indices(a.e.length, i => retained.has(a.e[i])));
  a.e = a.e.map(edge);
  deltas(a.e, false);
  lanes.save();
  console.log(`Regional streets: ${edges.length} edges, ${vertices.length} nodes`);
}

export function region(src, dir, keepTile, inArea) {
  const index = json(join(src, 'world/index.json'));
  index.tiles = index.tiles.filter(keepTile);
  const tiles = new Set(index.tiles.map(([i,j]) => i + '_' + j + '.bin'));
  assert(tiles.size, 'No tiles in the selected area');
  cpSync(src, dir, { recursive: true, filter(file) {
    const path = relative(src, file).split(sep).join('/');
    if (path.startsWith('world/tiles/')) return tiles.has(path.slice('world/tiles/'.length));
    return path !== 'world/index.json' && path !== 'world/ground.png';
  } });
  write(join(dir, 'world/index.json'), index);
  assert.deepEqual(new Set(readdirSync(join(dir, 'world/tiles'))), tiles);
  const pack = name => editPacked(join(dir, name + '.bin'));
  destinations(dir, pack, inArea);
  scenery(pack, keepTile, inArea);
  streets(dir, pack, keepTile, inArea);
  console.log(`Regional world: ${tiles.size} tiles`);
}
