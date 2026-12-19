export const WORLD_SIZE = 1024;
export const TILE_SIZE = 16;
export const GRID_SIZE = 64;

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const LANDMARKS = {
  rumahGadangDoor: { x: 504, y: 238 } as Point,
  rumahGadangReturn: { x: 504, y: 256 } as Point,
  surauDoor: { x: 162, y: 238 } as Point,
  surauReturn: { x: 162, y: 258 } as Point,
  lapauDoor: { x: 808, y: 764 } as Point,
  lapauReturn: { x: 808, y: 790 } as Point,
  sawahRect: { x: 11, y: 648, w: 184, h: 87 } as Rect,
  sawahInteract: { x: 216, y: 688 } as Point,
  kincirAirInteract: { x: 160, y: 544 } as Point,
  rangkiangInteract: { x: 892, y: 376 } as Point,
  lapauInteract: { x: 808, y: 788 } as Point,
  sipakTekongCenter: { x: 508, y: 510 } as Point,
  npcTari: { x: 562, y: 276 } as Point,
  npcSipak: { x: 548, y: 508 } as Point,
  npcPacu: { x: 318, y: 656 } as Point,
  npcLandik: { x: 618, y: 478 } as Point,
  npcSilek: { x: 216, y: 296 } as Point,
  npcLapau: { x: 808, y: 764 } as Point,
  npcIntan: { x: 288, y: 488 } as Point,
  npcUdaHendra: { x: 776, y: 224 } as Point,
  npcNiniakNur: { x: 824, y: 392 } as Point,
  npcNadya: { x: 872, y: 584 } as Point,
  defaultSpawn: { x: 508, y: 388 } as Point,
} as const;

export interface TiledProperty {
  name: string;
  type: string;
  value: string | number | boolean;
}

export interface TiledTileLayer {
  id: number;
  name: string;
  type: 'tilelayer';
  width: number;
  height: number;
  opacity: number;
  visible: boolean;
  x: number;
  y: number;
  data: number[];
}

export interface TiledObject {
  id: number;
  name: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  point?: boolean;
  properties?: TiledProperty[];
}

export interface TiledObjectLayer {
  id: number;
  name: string;
  type: 'objectgroup';
  opacity: number;
  visible: boolean;
  x: number;
  y: number;
  objects: TiledObject[];
}

export interface TiledTileset {
  firstgid: number;
  name: string;
  tilewidth: number;
  tileheight: number;
  tilecount: number;
  columns: number;
}

export interface TiledCollisionMap {
  compressionlevel: number;
  height: number;
  width: number;
  infinite: boolean;
  orientation: 'orthogonal';
  renderorder: 'right-down';
  tiledversion: string;
  tileheight: number;
  tilewidth: number;
  type: 'map';
  version: string;
  nextlayerid: number;
  nextobjectid: number;
  tilesets: TiledTileset[];
  layers: Array<TiledTileLayer | TiledObjectLayer>;
}

export function extractGrid(
  mapJson: TiledCollisionMap,
  layerName: string,
): number[][] {
  const layer = mapJson.layers.find(
    (l): l is TiledTileLayer => l.type === 'tilelayer' && l.name === layerName,
  );
  if (!layer) {
    throw new Error(`Tile layer "${layerName}" not found in collision map`);
  }
  const { width, height, data } = layer;
  const grid: number[][] = [];
  for (let y = 0; y < height; y++) {
    const row: number[] = new Array(width);
    const offset = y * width;
    for (let x = 0; x < width; x++) {
      row[x] = data[offset + x] > 0 ? 1 : 0;
    }
    grid.push(row);
  }
  return grid;
}

export function extractWaypoints(
  mapJson: TiledCollisionMap,
  kind: 'waypoint' | 'hiding' | string,
): Point[] {
  const layer = mapJson.layers.find(
    (l): l is TiledObjectLayer =>
      l.type === 'objectgroup' && l.name === 'landmarks',
  );
  if (!layer) {
    return [];
  }
  return layer.objects
    .filter((obj) => {
      if (obj.type === kind) return true;
      const kindProp = obj.properties?.find((p) => p.name === 'kind');
      return kindProp?.value === kind;
    })
    .map((obj) => ({ x: obj.x, y: obj.y }));
}
