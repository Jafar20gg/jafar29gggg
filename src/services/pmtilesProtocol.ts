export interface PMTilesHeaderInfo {
  rootOffset: number;
  rootLength: number;
  leafDirsOffset: number;
  leafDirsLength: number;
  tileDataOffset: number;
  internalCompression: number;
  tileCompression: number;
  tileType: number;
  minZoom: number;
  maxZoom: number;
}

interface DirEntry {
  tileId: number;
  offset: number;
  length: number;
  runLength: number;
}

const localPmtilesFiles = new Map<string, File>();

export function registerLocalPmtilesFile(file: File): string {
  const id = `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  localPmtilesFiles.set(id, file);
  return `local-pmtiles://${id}`;
}

function rotateHilbert(n: number, x: number, y: number, rx: number, ry: number): [number, number] {
  if (ry === 0) {
    if (rx === 1) {
      x = n - 1 - x;
      y = n - 1 - y;
    }
    return [y, x];
  }
  return [x, y];
}

export function zxyToTileId(z: number, x: number, y: number): number {
  if (z === 0) return 0;
  let acc = 0;
  for (let i = 0; i < z; i += 1) {
    acc += 4 ** i;
  }
  const n = 2 ** z;
  let rx = 0;
  let ry = 0;
  let d = 0;
  let tx = x;
  let ty = y;
  for (let s = n / 2; s >= 1; s /= 2) {
    rx = (tx & s) > 0 ? 1 : 0;
    ry = (ty & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    const [nx, ny] = rotateHilbert(s * 2, tx, ty, rx, ry);
    tx = nx;
    ty = ny;
  }
  return acc + d;
}

export function parsePmtilesHeader(buf: ArrayBuffer): PMTilesHeaderInfo {
  const view = new DataView(buf);
  const magic = String.fromCharCode(...new Uint8Array(buf, 0, 7));
  if (magic !== 'PMTiles' || view.getUint8(7) !== 3) {
    throw new Error('Invalid PMTiles v3 header');
  }
  const u64 = (off: number) => Number(view.getBigUint64(off, true));
  return {
    rootOffset: u64(8),
    rootLength: u64(16),
    leafDirsOffset: u64(40),
    leafDirsLength: u64(48),
    tileDataOffset: u64(56),
    internalCompression: view.getUint8(97),
    tileCompression: view.getUint8(98),
    tileType: view.getUint8(99),
    minZoom: view.getUint8(100),
    maxZoom: view.getUint8(101),
  };
}

function readVarint(bytes: Uint8Array, state: { pos: number }): number {
  let val = 0;
  let shift = 0;
  while (state.pos < bytes.length) {
    const b = bytes[state.pos++];
    val += (b & 0x7f) * 2 ** shift;
    if ((b & 0x80) === 0) return val;
    shift += 7;
  }
  return val;
}

async function gunzipIfNeeded(bytes: Uint8Array, compression: number): Promise<Uint8Array> {
  if (compression !== 2 || typeof DecompressionStream === 'undefined') {
    return bytes;
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const stream = new Blob([copy.buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

function deserializeDirectory(bytes: Uint8Array): DirEntry[] {
  const state = { pos: 0 };
  const numEntries = readVarint(bytes, state);
  const entries: DirEntry[] = [];
  let lastId = 0;
  for (let i = 0; i < numEntries; i += 1) {
    lastId += readVarint(bytes, state);
    entries.push({ tileId: lastId, offset: 0, length: 0, runLength: 0 });
  }
  for (let i = 0; i < numEntries; i += 1) {
    entries[i].runLength = readVarint(bytes, state);
  }
  for (let i = 0; i < numEntries; i += 1) {
    entries[i].length = readVarint(bytes, state);
  }
  for (let i = 0; i < numEntries; i += 1) {
    const rawOff = readVarint(bytes, state);
    if (rawOff === 0 && i > 0) {
      entries[i].offset = entries[i - 1].offset + entries[i - 1].length;
    } else {
      entries[i].offset = rawOff - 1;
    }
  }
  return entries;
}

function findEntry(entries: DirEntry[], tileId: number): DirEntry | null {
  let lo = 0;
  let hi = entries.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const e = entries[mid];
    if (tileId < e.tileId) {
      hi = mid - 1;
    } else if (e.runLength > 0 && tileId >= e.tileId + e.runLength) {
      lo = mid + 1;
    } else if (e.runLength === 0 && tileId > e.tileId) {
      lo = mid + 1;
    } else {
      return e;
    }
  }
  return null;
}

async function fetchRange(source: string, offset: number, length: number): Promise<ArrayBuffer> {
  if (source.startsWith('local-pmtiles://')) {
    const file = localPmtilesFiles.get(source.replace('local-pmtiles://', ''));
    if (!file) throw new Error('Local PMTiles file is no longer in session memory');
    return file.slice(offset, offset + length).arrayBuffer();
  }
  const res = await fetch(source, {
    headers: { Range: `bytes=${offset}-${offset + length - 1}` },
  });
  if (!res.ok && res.status !== 206) {
    throw new Error(`PMTiles HTTP range error: ${res.status}`);
  }
  return res.arrayBuffer();
}

const headerCache = new Map<string, Promise<PMTilesHeaderInfo>>();
const dirCache = new Map<string, Promise<DirEntry[]>>();

async function getArchiveHeader(source: string): Promise<PMTilesHeaderInfo> {
  let p = headerCache.get(source);
  if (!p) {
    p = fetchRange(source, 0, 127).then(parsePmtilesHeader);
    headerCache.set(source, p);
  }
  return p;
}

async function getDirectory(
  source: string,
  offset: number,
  length: number,
  compression: number,
): Promise<DirEntry[]> {
  const key = `${source}:${offset}:${length}`;
  let p = dirCache.get(key);
  if (!p) {
    p = fetchRange(source, offset, length)
      .then((ab) => gunzipIfNeeded(new Uint8Array(ab), compression))
      .then(deserializeDirectory);
    dirCache.set(key, p);
  }
  return p;
}

/**
 * Decodes a single z/x/y raster tile from a local or remote PMTiles v3 archive
 * into an Object URL usable directly inside Leaflet L.GridLayer on CRS.Simple game maps.
 */
export async function fetchPmtilesTileObjectUrl(
  archiveUrl: string,
  z: number,
  x: number,
  y: number,
): Promise<string | null> {
  if (z < 0 || x < 0 || y < 0) return null;
  try {
    const hdr = await getArchiveHeader(archiveUrl);
    if (z < hdr.minZoom || z > hdr.maxZoom) return null;
    const tileId = zxyToTileId(z, x, y);
    const rootDir = await getDirectory(
      archiveUrl,
      hdr.rootOffset,
      hdr.rootLength,
      hdr.internalCompression,
    );
    let entry = findEntry(rootDir, tileId);
    if (entry && entry.runLength === 0) {
      const leafDir = await getDirectory(
        archiveUrl,
        hdr.leafDirsOffset + entry.offset,
        entry.length,
        hdr.internalCompression,
      );
      entry = findEntry(leafDir, tileId);
    }
    if (!entry || entry.length === 0) return null;
    const rawTile = await fetchRange(archiveUrl, hdr.tileDataOffset + entry.offset, entry.length);
    const decoded = await gunzipIfNeeded(new Uint8Array(rawTile), hdr.tileCompression);
    const copy = new Uint8Array(decoded.byteLength);
    copy.set(decoded);
    const mime = hdr.tileType === 3 ? 'image/webp' : hdr.tileType === 2 ? 'image/png' : 'image/jpeg';
    return URL.createObjectURL(new Blob([copy.buffer], { type: mime }));
  } catch {
    return null;
  }
}
