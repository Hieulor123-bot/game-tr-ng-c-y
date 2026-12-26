export const mapConfig = {
    terrain: { width: 240, depth: 240, color: 0x7cb342 },
    spawn: { x: 0, z: 10 },
    farmhouse: { x: -36, z: -36, width: 10, depth: 8 },
    barn: { x: 36, z: -36, width: 11, depth: 8 },
    pond: { x: 50, z: 47, radius: 8 },
    sellHouse: { x: 50, z: 10 },
    plotGrid: {
        rows: 8,
        cols: 8,
        totalCells: 64,
        cellsPerBed: 1,
        // Eight standalone columns. The larger middle gap preserves the main path.
        xPositions: [-36, -26, -16, -6, 6, 16, 26, 36],
        // Two four-row fields separated by the horizontal path.
        zPositions: [-26, -16, -6, 4, 18, 28, 38, 48],
        bedSize: 5.5,
        cellSize: 4.8,
        cropClearance: 4.35,
        maxCropHeight: 5.4,
        minCenterSpacing: 10
    },
    quickTravel: {
        garden: { x: 0, z: 10 },
        spawn: { x: 0, z: -50 }
    }
};
