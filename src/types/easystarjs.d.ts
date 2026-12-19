declare module 'easystarjs' {
  export enum Direction {
    TOP = 'TOP',
    TOP_RIGHT = 'TOP_RIGHT',
    RIGHT = 'RIGHT',
    BOTTOM_RIGHT = 'BOTTOM_RIGHT',
    BOTTOM = 'BOTTOM',
    BOTTOM_LEFT = 'BOTTOM_LEFT',
    LEFT = 'LEFT',
    TOP_LEFT = 'TOP_LEFT',
  }

  export interface Point {
    x: number;
    y: number;
  }

  export class js {
    setGrid(grid: number[][]): void;
    setAcceptableTiles(tiles: number | number[]): void;
    enableDiagonals(): void;
    disableDiagonals(): void;
    enableCornerCutting(): void;
    disableCornerCutting(): void;
    setIterationsPerCalculation(iterations: number): void;
    findPath(
      startX: number,
      startY: number,
      endX: number,
      endY: number,
      callback: (path: Point[] | null) => void,
    ): number;
    calculate(): void;
  }
}
