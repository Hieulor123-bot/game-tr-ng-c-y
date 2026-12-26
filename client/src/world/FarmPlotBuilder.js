import * as THREE from 'three';
import { mapConfig } from '../data/mapConfig.js';

const FURROWS_PER_PLOT = 3;

/**
 * Builds 64 standalone planting plots in an 8x8 field.
 *
 * Every visible soil square maps to exactly one backend slot (plot_1..plot_64).
 * Plot centers are at least ten world units apart, so large crops remain readable
 * and do not overlap neighbouring slots. Bed bases and furrows are instanced;
 * only the 64 clickable soil surfaces are individual Mesh objects.
 */
export class FarmPlotBuilder {
    static build(scene, cache) {
        const plots = [];
        const group = new THREE.Group();
        group.name = 'farm-plots-standalone-64';

        const grid = mapConfig.plotGrid;
        const xPositions = Array.isArray(grid.xPositions) ? grid.xPositions : [];
        const zPositions = Array.isArray(grid.zPositions) ? grid.zPositions : [];
        const expectedCount = Number(grid.totalCells || 64);
        const bedSize = Number(grid.bedSize || 5.5);
        const cellSize = Number(grid.cellSize || 4.8);
        const cropClearance = Number(grid.cropClearance || 4.35);
        const maxCropHeight = Number(grid.maxCropHeight || 5.4);
        const minCenterSpacing = Math.max(bedSize, Number(grid.minCenterSpacing || 10));

        if (xPositions.length * zPositions.length !== expectedCount) {
            throw new Error(`INVALID_PLOT_LAYOUT:${xPositions.length}x${zPositions.length}!=${expectedCount}`);
        }

        const validateSpacing = (axis, label) => {
            for (let index = 1; index < axis.length; index += 1) {
                const distance = Number(axis[index]) - Number(axis[index - 1]);
                if (!Number.isFinite(distance) || distance < minCenterSpacing) {
                    throw new Error(`PLOT_SPACING_TOO_SMALL:${label}:${index}:${distance}`);
                }
            }
        };
        validateSpacing(xPositions, 'x');
        validateSpacing(zPositions, 'z');

        const bedGeometry = cache.getGeometry('farm-standalone-bed-base-v184', () => new THREE.BoxGeometry(bedSize, 0.14, bedSize));
        const cellGeometry = cache.getGeometry('farm-standalone-cell-v184', () => new THREE.BoxGeometry(cellSize, 0.18, cellSize));
        const furrowGeometry = cache.getGeometry('farm-standalone-furrow-v6', () => new THREE.BoxGeometry(cellSize - 0.5, 0.045, 0.11));
        const railXGeometry = cache.getGeometry('farm-raised-bed-rail-x-v6', () => new THREE.BoxGeometry(bedSize + 0.35, 0.36, 0.28));
        const railZGeometry = cache.getGeometry('farm-raised-bed-rail-z-v6', () => new THREE.BoxGeometry(0.28, 0.36, bedSize + 0.35));
        const postGeometry = cache.getGeometry('farm-raised-bed-post-v6', () => new THREE.BoxGeometry(0.46, 0.52, 0.46));
        const bedMaterial = cache.getMaterial('farm-standalone-bed-base-mat-v184', {
            color: 0x855c38,
            roughness: 1,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1
        });
        const soilMaterial = cache.getMaterial('farm-standalone-soil-mat-v184', {
            color: 0x5f402f,
            roughness: 1,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2
        });
        const furrowMaterial = cache.getMaterial('farm-standalone-furrow-mat-v184', {
            color: 0x4a3225,
            roughness: 1,
            polygonOffset: true,
            polygonOffsetFactor: -3,
            polygonOffsetUnits: -3
        });
        const borderMaterial = cache.getMaterial('farm-raised-bed-border-mat-v6', {
            color: 0x9b6231,
            roughness: 0.9
        });
        const postMaterial = cache.getMaterial('farm-raised-bed-post-mat-v6', {
            color: 0x754521,
            roughness: 0.93
        });

        const bedBases = new THREE.InstancedMesh(bedGeometry, bedMaterial, expectedCount);
        bedBases.name = 'farm-standalone-bed-bases';
        bedBases.receiveShadow = true;
        bedBases.castShadow = false;
        bedBases.frustumCulled = false;
        bedBases.instanceMatrix.setUsage(THREE.StaticDrawUsage);

        const furrows = new THREE.InstancedMesh(furrowGeometry, furrowMaterial, expectedCount * FURROWS_PER_PLOT);
        furrows.name = 'farm-standalone-furrows';
        furrows.receiveShadow = true;
        furrows.castShadow = false;
        furrows.frustumCulled = false;
        furrows.instanceMatrix.setUsage(THREE.StaticDrawUsage);

        const borderX = new THREE.InstancedMesh(railXGeometry, borderMaterial, expectedCount * 2);
        borderX.name = 'farm-raised-bed-border-x-v6';
        const borderZ = new THREE.InstancedMesh(railZGeometry, borderMaterial, expectedCount * 2);
        borderZ.name = 'farm-raised-bed-border-z-v6';
        const cornerPosts = new THREE.InstancedMesh(postGeometry, postMaterial, expectedCount * 4);
        cornerPosts.name = 'farm-raised-bed-corner-posts-v6';
        for (const mesh of [borderX, borderZ, cornerPosts]) {
            mesh.receiveShadow = true;
            mesh.castShadow = true;
            mesh.frustumCulled = false;
            mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
        }

        const matrix = new THREE.Matrix4();
        const position = new THREE.Vector3();
        const quaternion = new THREE.Quaternion();
        const scale = new THREE.Vector3(1, 1, 1);
        const furrowStep = cellSize / (FURROWS_PER_PLOT + 1);
        let plotIndex = 1;
        let bedIndex = 0;
        let furrowIndex = 0;
        let borderXIndex = 0;
        let borderZIndex = 0;
        let postIndex = 0;

        for (let row = 0; row < zPositions.length; row += 1) {
            const z = Number(zPositions[row]);
            for (let col = 0; col < xPositions.length; col += 1) {
                const x = Number(xPositions[col]);
                const id = `plot_${plotIndex}`;

                position.set(x, 0.07, z);
                matrix.compose(position, quaternion, scale);
                bedBases.setMatrixAt(bedIndex, matrix);
                bedIndex += 1;

                const plot = new THREE.Mesh(cellGeometry, soilMaterial);
                plot.name = id;
                plot.position.set(x, 0.19, z);
                plot.receiveShadow = true;
                plot.castShadow = false;
                // Mobile orientation/fullscreen transitions can briefly produce stale
                // frustum planes. Keep the 64 critical soil meshes visible.
                plot.frustumCulled = false;
                plot.userData.isPlot = true;
                plot.userData.isStandalonePlot = true;
                plot.userData.id = id;
                plot.userData.plotIndex = plotIndex;
                plot.userData.gridRow = row;
                plot.userData.gridCol = col;
                plot.userData.cellWidth = cellSize;
                plot.userData.cellDepth = cellSize;
                plot.userData.cropClearance = cropClearance;
                plot.userData.maxCropHeight = maxCropHeight;

                const cropAnchor = new THREE.Group();
                cropAnchor.name = 'cropAnchor';
                cropAnchor.position.y = 0.14;
                plot.add(cropAnchor);

                group.add(plot);
                plots.push(plot);

                for (let furrow = 1; furrow <= FURROWS_PER_PLOT; furrow += 1) {
                    const localZ = -cellSize / 2 + furrowStep * furrow;
                    position.set(x, 0.305, z + localZ);
                    matrix.compose(position, quaternion, scale);
                    furrows.setMatrixAt(furrowIndex, matrix);
                    furrowIndex += 1;
                }

                const halfBorder = bedSize * 0.5 + 0.06;
                for (const localZ of [-halfBorder, halfBorder]) {
                    position.set(x, 0.34, z + localZ);
                    matrix.compose(position, quaternion, scale);
                    borderX.setMatrixAt(borderXIndex, matrix);
                    borderXIndex += 1;
                }
                for (const localX of [-halfBorder, halfBorder]) {
                    position.set(x + localX, 0.34, z);
                    matrix.compose(position, quaternion, scale);
                    borderZ.setMatrixAt(borderZIndex, matrix);
                    borderZIndex += 1;
                }
                for (const localX of [-halfBorder, halfBorder]) {
                    for (const localZ of [-halfBorder, halfBorder]) {
                        position.set(x + localX, 0.42, z + localZ);
                        matrix.compose(position, quaternion, scale);
                        cornerPosts.setMatrixAt(postIndex, matrix);
                        postIndex += 1;
                    }
                }

                plotIndex += 1;
            }
        }

        bedBases.instanceMatrix.needsUpdate = true;
        furrows.instanceMatrix.needsUpdate = true;
        borderX.instanceMatrix.needsUpdate = true;
        borderZ.instanceMatrix.needsUpdate = true;
        cornerPosts.instanceMatrix.needsUpdate = true;
        bedBases.computeBoundingBox?.();
        bedBases.computeBoundingSphere?.();
        furrows.computeBoundingBox?.();
        furrows.computeBoundingSphere?.();
        for (const mesh of [borderX, borderZ, cornerPosts]) {
            mesh.computeBoundingBox?.();
            mesh.computeBoundingSphere?.();
        }
        group.add(bedBases, furrows, borderX, borderZ, cornerPosts);
        scene.add(group);
        return plots;
    }
}
