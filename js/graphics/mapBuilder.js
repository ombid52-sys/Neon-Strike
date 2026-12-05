/* Dual-Mode 3D GLB Arena Builder (Clock Tower CPC & Bermuda Compound TDM), Spatial-Grid Physics & Afternoon Lighting */
(function () {
  'use strict';

  const CELL_SIZE = 3.0;
  const WALKABLE_NY = 0.50;
  const CEILING_NY = 0.45;
  const STEP_CLEARANCE = 0.48;
  const EPS = 1e-6;

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  class MapBuilder {
    constructor(textures, modelFactory) {
      this.textures = textures;
      this.modelFactory = modelFactory || null;
      this.group = null;
      this.colliders = [];
      this.ramps = [];
      this.barrels = [];
      this.controlPoints = [];
      this.waypoints = [];
      this.wpEdges = [];
      this.indoorWaypoints = [];
      this.upperWaypoints = [];
      this.outdoorWaypoints = [];
      this.cpWaypoints = [];
      this.mapBounds = { minX: -52, maxX: 52, minZ: -42, maxZ: 42, halfX: 52, halfZ: 42, minY: -2, maxY: 26 };
      this.spawnConfig = {
        alpha: { x: -6, y: 4.5, z: -28, yaw: 0, axis: 'x' },
        bravo: { x: 14, y: 4.5, z: 34, yaw: Math.PI, axis: 'x' }
      };

      // Spatial triangle collision/raycast structures
      this.tris = [];
      this.grid = new Map();
      this.rayStamp = null;
      this.rayStampId = 1;
      this.floorBaseline = 0;
      this.minPlayableFloorY = -0.45;

      // Reusable raycast / closest-point scratch vectors (zero GC in hot loops)
      this._v0 = new THREE.Vector3();
      this._v1 = new THREE.Vector3();
      this._v2 = new THREE.Vector3();
      this._e1 = new THREE.Vector3();
      this._e2 = new THREE.Vector3();
      this._pvec = new THREE.Vector3();
      this._tvec = new THREE.Vector3();
      this._qvec = new THREE.Vector3();
      this._cp = new THREE.Vector3();
      this._dir = new THREE.Vector3();
      this._clipBuf0 = new Float64Array(18);
      this._clipBuf1 = new Float64Array(18);
      this._clipBuf2 = new Float64Array(18);
    }

    build(scene, mode) {
      this.group = new THREE.Group();
      this.colliders = [];
      this.ramps = [];
      this.barrels = [];
      this.controlPoints = [];
      this.waypoints = [];
      this.wpEdges = [];
      this.indoorWaypoints = [];
      this.upperWaypoints = [];
      this.outdoorWaypoints = [];
      this.cpWaypoints = [];
      this.tris = [];
      this.grid.clear();
      this.rayStamp = null;
      this.rayStampId = 1;

      const isTdm = (mode === 'tdm');
      this.buildAfternoonSkyAndLighting(scene, isTdm);

      if (isTdm) {
        this.buildBermudaTDM(this.group);
      } else {
        this.buildClockTowerCPC(this.group);
      }

      scene.add(this.group);
      return this.group;
    }

    /* ==========================================================================
       CRISP AFTERNOON SKY & DIRECTIONAL LIGHTING
    ========================================================================== */
    buildAfternoonSkyAndLighting(scene, isTdm) {
      const skyColorHex = isTdm ? 0x6db3ee : 0x76b8f2;
      const fogColorHex = isTdm ? 0x9ac6ea : 0x9ec7ea;
      scene.background = new THREE.Color(skyColorHex);
      scene.fog = new THREE.FogExp2(fogColorHex, isTdm ? 0.0042 : 0.0038);

      // Sky Dome with warm sunny afternoon zenith-to-horizon gradient & sun glow
      const skyTex = this.createAfternoonSkyTexture();
      const skyGeo = new THREE.SphereGeometry(280, 24, 16);
      const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false });
      const skyMesh = new THREE.Mesh(skyGeo, skyMat);
      skyMesh.renderOrder = -10;
      this.group.add(skyMesh);

      // Primary Afternoon Sky/Ground Hemisphere Light (balanced contrast + shadow clarity)
      const hemi = new THREE.HemisphereLight(0xdff0ff, isTdm ? 0x6f6856 : 0x73685a, isTdm ? 0.78 : 0.76);
      scene.add(hemi);

      // Afternoon Sun Key Light (~55 deg elevation, warm crisp daylight without overexposure)
      const sun = new THREE.DirectionalLight(0xfff0d2, isTdm ? 1.56 : 1.52);
      sun.position.set(52, 76, 36);
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.camera.near = 6;
      sun.shadow.camera.far = 210;
      const sc = isTdm ? 52 : 62;
      sun.shadow.camera.left = -sc;
      sun.shadow.camera.right = sc;
      sun.shadow.camera.top = sc;
      sun.shadow.camera.bottom = -sc;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.03;
      scene.add(sun);

      // Opposing cool skylight bounce so north faces and doorways remain clear without crushing blacks
      const fill = new THREE.DirectionalLight(0xa3ceff, 0.36);
      fill.position.set(-48, 34, -40);
      scene.add(fill);
    }

    createAfternoonSkyTexture() {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 256;
      const ctx = c.getContext('2d');
      const g = ctx.createLinearGradient(0, 0, 0, c.height);
      g.addColorStop(0.0, '#2b6cb8');
      g.addColorStop(0.28, '#4e93dc');
      g.addColorStop(0.55, '#89c2f2');
      g.addColorStop(0.78, '#cbe3f8');
      g.addColorStop(1.0, '#d8d2c5');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, c.width, c.height);

      // Soft warm afternoon sun halo
      const sg = ctx.createRadialGradient(340, 74, 4, 340, 74, 88);
      sg.addColorStop(0.0, 'rgba(255, 250, 232, 0.95)');
      sg.addColorStop(0.18, 'rgba(255, 240, 204, 0.52)');
      sg.addColorStop(0.55, 'rgba(255, 228, 178, 0.14)');
      sg.addColorStop(1.0, 'rgba(255, 228, 178, 0.0)');
      ctx.fillStyle = sg;
      ctx.fillRect(0, 0, c.width, c.height);

      const tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      return tex;
    }

    /* ==========================================================================
       GLB SPATIAL TRIANGLE INDEXING (FLOORS, RAMPS, WALLS, ROOFS, RAYCASTS)
    ========================================================================== */
    cellKey(cx, cz) {
      return (cx + 256) * 512 + (cz + 256);
    }

    indexMapGeometry(root, floorBaseline) {
      this.floorBaseline = floorBaseline;
      root.updateMatrixWorld(true);

      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      const c = new THREE.Vector3();
      const ab = new THREE.Vector3();
      const ac = new THREE.Vector3();
      const nrm = new THREE.Vector3();

      const wallCells = new Map();
      const rampCells = new Map();

      root.traverse(node => {
        if (!node.isMesh || !node.geometry) return;
        const pos = node.geometry.attributes && node.geometry.attributes.position;
        if (!pos) return;

        const mat = Array.isArray(node.material) ? node.material[0] : node.material;
        const matName = mat && mat.name ? mat.name : '';
        const isFoliage = !!(mat && (mat.alphaTest > 0 || mat.transparent));
        const isLowerGrassMat = (matName === 'Material.001' || matName === 'Material.031');
        const matWorld = node.matrixWorld;
        const idx = node.geometry.index;
        const count = idx ? idx.count : pos.count;

        for (let i = 0; i + 2 < count; i += 3) {
          const i0 = idx ? idx.getX(i) : i;
          const i1 = idx ? idx.getX(i + 1) : (i + 1);
          const i2 = idx ? idx.getX(i + 2) : (i + 2);

          a.fromBufferAttribute(pos, i0).applyMatrix4(matWorld);
          b.fromBufferAttribute(pos, i1).applyMatrix4(matWorld);
          c.fromBufferAttribute(pos, i2).applyMatrix4(matWorld);

          ab.subVectors(b, a);
          ac.subVectors(c, a);
          nrm.crossVectors(ab, ac);
          const area2 = nrm.length();
          if (area2 < 1e-6) continue;
          nrm.divideScalar(area2);

          const minX = Math.min(a.x, b.x, c.x);
          const maxX = Math.max(a.x, b.x, c.x);
          const minY = Math.min(a.y, b.y, c.y);
          const maxY = Math.max(a.y, b.y, c.y);
          const minZ = Math.min(a.z, b.z, c.z);
          const maxZ = Math.max(a.z, b.z, c.z);

          // Skip out-of-bounds distant terrain skirts for collision grid speed
          if (maxX < this.mapBounds.minX - 6 || minX > this.mapBounds.maxX + 6 ||
              maxZ < this.mapBounds.minZ - 6 || minZ > this.mapBounds.maxZ + 6) {
            continue;
          }

          const ny = nrm.y;
          const isLowerGrassTri = isLowerGrassMat || (maxY < this.minPlayableFloorY);
          const isWalkable = !isFoliage && !isLowerGrassTri && (ny >= WALKABLE_NY);
          const isWall = !isFoliage && !isLowerGrassTri && (Math.abs(ny) < WALKABLE_NY);
          const isCeiling = !isFoliage && !isLowerGrassTri && (Math.abs(ny) >= CEILING_NY);

          const triIdx = this.tris.length;
          this.tris.push({
            ax: a.x, ay: a.y, az: a.z,
            bx: b.x, by: b.y, bz: b.z,
            cx: c.x, cy: c.y, cz: c.z,
            nx: nrm.x, ny, nz: nrm.z,
            minX, maxX, minY, maxY, minZ, maxZ,
            isWalkable,
            isWall,
            isCeiling,
            isFoliage
          });

          const cMinX = Math.floor(minX / CELL_SIZE);
          const cMaxX = Math.floor(maxX / CELL_SIZE);
          const cMinZ = Math.floor(minZ / CELL_SIZE);
          const cMaxZ = Math.floor(maxZ / CELL_SIZE);

          for (let gx = cMinX; gx <= cMaxX; gx++) {
            for (let gz = cMinZ; gz <= cMaxZ; gz++) {
              const key = this.cellKey(gx, gz);
              let bucket = this.grid.get(key);
              if (!bucket) {
                bucket = [];
                this.grid.set(key, bucket);
              }
              bucket.push(triIdx);

              // Collect compact architectural footprint boxes for HUD minimap
              if (isWall && maxY > floorBaseline + 1.2 && minY < floorBaseline + 14.0) {
                if (!wallCells.has(key)) wallCells.set(key, { gx, gz, maxY });
              } else if (isWalkable && ny < 0.94 && maxY > floorBaseline + 0.6 && maxY < floorBaseline + 8.0) {
                if (!rampCells.has(key)) rampCells.set(key, { gx, gz, minY, maxY });
              }
            }
          }
        }
      });

      this.rayStamp = new Int32Array(this.tris.length);

      wallCells.forEach(cell => {
        const x0 = cell.gx * CELL_SIZE;
        const z0 = cell.gz * CELL_SIZE;
        this.colliders.push({
          minX: x0, maxX: x0 + CELL_SIZE,
          minY: floorBaseline, maxY: cell.maxY,
          minZ: z0, maxZ: z0 + CELL_SIZE
        });
      });
      rampCells.forEach(cell => {
        const x0 = cell.gx * CELL_SIZE;
        const z0 = cell.gz * CELL_SIZE;
        this.ramps.push({
          minX: x0, maxX: x0 + CELL_SIZE,
          minZ: z0, maxZ: z0 + CELL_SIZE,
          y0: cell.minY, y1: cell.maxY
        });
      });
    }

    instantiateMapAsset(modelKey, scale, offsetX, offsetY, offsetZ, fallbackFloorY) {
      if (this.modelFactory && typeof this.modelFactory.instantiateMapGLB === 'function') {
        const glbRoot = this.modelFactory.instantiateMapGLB(modelKey);
        if (glbRoot) {
          glbRoot.scale.setScalar(scale);
          glbRoot.position.set(offsetX, offsetY, offsetZ);
          this.group.add(glbRoot);
          this.indexMapGeometry(glbRoot, fallbackFloorY);
          return true;
        }
      }

      // Minimal safety ground plane only if asset fails unexpectedly
      const floorGeo = new THREE.PlaneGeometry(110, 110);
      floorGeo.rotateX(-Math.PI / 2);
      const floorMat = new THREE.MeshStandardMaterial({ color: 0x9aa4ae, roughness: 0.85, metalness: 0.05 });
      const floor = new THREE.Mesh(floorGeo, floorMat);
      floor.receiveShadow = true;
      floor.position.y = fallbackFloorY;
      this.group.add(floor);
      this.indexMapGeometry(floor, fallbackFloorY);
      return false;
    }

    /* ==========================================================================
       MAP 1: CLOCK TOWER — 5v5 Control Point Clash (Map_ControlPointClash.glb)
       Aligned to y = 0.0 on the white stone plaza & locked above outer grass
    ========================================================================== */
    buildClockTowerCPC(group) {
      this.minPlayableFloorY = -0.45;
      this.mapBounds = { minX: -36, maxX: 40, minZ: -12, maxZ: 33, halfX: 38, halfZ: 22.5, minY: -0.45, maxY: 22 };
      this.instantiateMapAsset('map_cpc', 72.0, 0, -3.70, 0, 0.0);

      const snapY = (x, z, hintY) => this.getGroundHeight(x, z, hintY, 0.45);
      const yAlpha = snapY(-8, -8, 4);
      const yBravo = snapY(6, 31, 4);

      this.spawnConfig = {
        alpha: { x: -8, y: yAlpha, z: -8, yaw: 0, axis: 'x' },
        bravo: { x: 6, y: yBravo, z: 31, yaw: Math.PI, axis: 'x' }
      };

      // Control Points A / B / C placed strictly on open white plaza & Clock Tower terrace
      this.addControlPoint(group, 'A', 'WEST PLAZA', -20, snapY(-20, 4, 4), 4, 4.5);
      this.addControlPoint(group, 'B', 'CLOCK TOWER', -12, snapY(-12, 14, 4), 14, 4.8);
      this.addControlPoint(group, 'C', 'TERRACE', 18, snapY(18, 18, 6), 18, 4.5);

      // Build specialized multi-floor map navmesh covering outdoor lanes, houses, doorways & stairs
      this.buildAutoNavMesh(this.spawnConfig.alpha.x, this.spawnConfig.alpha.z);
    }

    /* ==========================================================================
       MAP 2: BERMUDA COMPOUND — 5v5 Team Deathmatch (Map_DeathmatchMap.glb)
       Strictly bounded to the paved compound area above outer grass hills
    ========================================================================== */
    buildBermudaTDM(group) {
      this.minPlayableFloorY = -0.45;
      this.mapBounds = { minX: -28, maxX: 15, minZ: -30, maxZ: 42, halfX: 21.5, halfZ: 36, minY: -0.45, maxY: 22 };
      this.instantiateMapAsset('map_tdm', 1.0, -18.0, -22.39, -3.0, 0.0);

      const snapY = (x, z, hintY) => this.getGroundHeight(x, z, hintY, 0.45);
      const yAlpha = snapY(-8, -20, 4);
      const yBravo = snapY(-6, 39, 4);

      this.spawnConfig = {
        alpha: { x: -8, y: yAlpha, z: -20, yaw: 0, axis: 'x' },
        bravo: { x: -6, y: yBravo, z: 39, yaw: Math.PI, axis: 'x' }
      };

      // Build specialized multi-floor map navmesh covering outdoor courtyard, compound houses & upper lanes
      this.buildAutoNavMesh(this.spawnConfig.alpha.x, this.spawnConfig.alpha.z);
    }

    /* ==========================================================================
       CONTROL POINT CAPTURE ZONE VISUALS (LOW-PROFILE HOLO RINGS)
    ========================================================================== */
    addControlPoint(group, id, label, x, y, z, radius) {
      const cpGroup = new THREE.Group();
      cpGroup.position.set(x, y + 0.05, z);

      const ringGeo = new THREE.RingGeometry(radius - 0.24, radius, 48);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xe6f2ff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
        depthWrite: false
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      cpGroup.add(ringMesh);

      const innerGeo = new THREE.CircleGeometry(radius - 0.25, 48);
      innerGeo.rotateX(-Math.PI / 2);
      const zoneMat = new THREE.MeshBasicMaterial({
        color: 0xf1f5f9,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const zoneMesh = new THREE.Mesh(innerGeo, zoneMat);
      zoneMesh.position.y = 0.01;
      cpGroup.add(zoneMesh);

      const beaconGeo = new THREE.CylinderGeometry(0.16, 0.22, 7.5, 16, 1, true);
      const beamMat = new THREE.MeshBasicMaterial({
        color: 0xf1f5f9,
        transparent: true,
        opacity: 0.20,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const beaconMesh = new THREE.Mesh(beaconGeo, beamMat);
      beaconMesh.position.y = 3.75;
      cpGroup.add(beaconMesh);

      group.add(cpGroup);
      this.controlPoints.push({
        id,
        label,
        x,
        y,
        z,
        pos: new THREE.Vector3(x, y, z),
        radius,
        owner: 'neutral',
        progress: 0,
        contested: false,
        group: cpGroup,
        ringMat,
        zoneMat,
        beamMat
      });
    }

    /* ==========================================================================
       SPATIAL TRIANGLE COLLISION, GROUND/RAMP SNAPPING, CEILING & BOUNDARY CLAMP
    ========================================================================== */
    triHeightAt(t, x, z) {
      const v0x = t.cx - t.ax, v0z = t.cz - t.az;
      const v1x = t.bx - t.ax, v1z = t.bz - t.az;
      const v2x = x - t.ax,    v2z = z - t.az;

      const dot00 = v0x * v0x + v0z * v0z;
      const dot01 = v0x * v1x + v0z * v1z;
      const dot02 = v0x * v2x + v0z * v2z;
      const dot11 = v1x * v1x + v1z * v1z;
      const dot12 = v1x * v2x + v1z * v2z;

      const denom = dot00 * dot11 - dot01 * dot01;
      if (Math.abs(denom) < 1e-10) return null;
      const inv = 1.0 / denom;
      const u = (dot11 * dot02 - dot01 * dot12) * inv;
      const v = (dot00 * dot12 - dot01 * dot02) * inv;
      if (u < -0.02 || v < -0.02 || (u + v) > 1.02) return null;
      return t.ay + u * (t.cy - t.ay) + v * (t.by - t.ay);
    }

    getRawGroundHeight(x, z, currentY, radius) {
      const r = radius || 0.42;
      const refY = (typeof currentY === 'number' && !isNaN(currentY)) ? (currentY + 1.10) : 40.0;
      let bestY = -1e9;

      const minGx = Math.floor((x - r) / CELL_SIZE);
      const maxGx = Math.floor((x + r) / CELL_SIZE);
      const minGz = Math.floor((z - r) / CELL_SIZE);
      const maxGz = Math.floor((z + r) / CELL_SIZE);

      const stampId = ++this.rayStampId;
      // 5 sample offsets (center + cardinal capsule edge points) keep edges/stairs crisp
      const sx0 = x, sz0 = z;
      const off = r * 0.55;

      for (let gx = minGx; gx <= maxGx; gx++) {
        for (let gz = minGz; gz <= maxGz; gz++) {
          const bucket = this.grid.get(this.cellKey(gx, gz));
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            const ti = bucket[i];
            if (this.rayStamp[ti] === stampId) continue;
            this.rayStamp[ti] = stampId;

            const t = this.tris[ti];
            if (!t.isWalkable) continue;
            if (t.minY > refY) continue;
            if (x + r < t.minX || x - r > t.maxX || z + r < t.minZ || z - r > t.maxZ) continue;

            // Sample center first, then narrow capsule perimeter only for stair/step continuity
            let h = this.triHeightAt(t, sx0, sz0);
            if (h === null || h > refY) {
              const samples = [
                [sx0 + off, sz0], [sx0 - off, sz0],
                [sx0, sz0 + off], [sx0, sz0 - off]
              ];
              for (let s = 0; s < 4; s++) {
                const hs = this.triHeightAt(t, samples[s][0], samples[s][1]);
                if (hs !== null && hs <= refY && hs > bestY && hs <= (typeof currentY === 'number' ? currentY + 0.65 : 40.0)) {
                  h = hs;
                  break;
                }
              }
            }
            if (h !== null && h <= refY && h > bestY) {
              bestY = h;
            }
          }
        }
      }

      return bestY < -1e8 ? null : bestY;
    }

    getGroundHeight(x, z, currentY, radius) {
      const h = this.getRawGroundHeight(x, z, currentY, radius);
      return h === null ? this.floorBaseline : h;
    }

    isOnPlayableWhiteArea(x, z, currentY) {
      const b = this.mapBounds;
      if (x < b.minX + 0.3 || x > b.maxX - 0.3 || z < b.minZ + 0.3 || z > b.maxZ - 0.3) return false;
      const h = this.getRawGroundHeight(x, z, currentY, 0.28);
      return (h !== null && h >= this.minPlayableFloorY);
    }

    closestPointOnSegment2D(px, pz, ax, az, bx, bz, out) {
      const abx = bx - ax;
      const abz = bz - az;
      const lenSq = abx * abx + abz * abz;
      let t = lenSq > 1e-10 ? ((px - ax) * abx + (pz - az) * abz) / lenSq : 0;
      t = clamp(t, 0, 1);
      out.x = ax + abx * t;
      out.z = az + abz * t;
    }

    closestPointOnTriXZ(px, pz, t, out) {
      // Test edges in 2D XZ + point-in-triangle
      if (this.triHeightAt(t, px, pz) !== null) {
        out.x = px;
        out.z = pz;
        return 0;
      }
      const c = this._cp;
      let bestX = t.ax, bestZ = t.az, bestDistSq = 1e18;
      const edges = [
        [t.ax, t.az, t.bx, t.bz],
        [t.bx, t.bz, t.cx, t.cz],
        [t.cx, t.cz, t.ax, t.az]
      ];
      for (let i = 0; i < 3; i++) {
        this.closestPointOnSegment2D(px, pz, edges[i][0], edges[i][1], edges[i][2], edges[i][3], c);
        const dx = px - c.x, dz = pz - c.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestX = c.x;
          bestZ = c.z;
        }
      }
      out.x = bestX;
      out.z = bestZ;
      return bestDistSq;
    }

    /* ==========================================================================
       3D Y-BAND TRIANGLE CLIPPING (PREVENTS RIGID OPEN AIR IN DOORWAYS & ROOMS)
    ========================================================================== */
    clipPolyPlaneY(inPts, inCnt, boundY, keepGreater, outPts) {
      if (inCnt === 0) return 0;
      let outCnt = 0;
      for (let i = 0; i < inCnt; i++) {
        const j = (i + 1) % inCnt;
        const ax = inPts[i * 3], ay = inPts[i * 3 + 1], az = inPts[i * 3 + 2];
        const bx = inPts[j * 3], by = inPts[j * 3 + 1], bz = inPts[j * 3 + 2];
        const aIn = keepGreater ? (ay >= boundY) : (ay <= boundY);
        const bIn = keepGreater ? (by >= boundY) : (by <= boundY);
        if (aIn && bIn) {
          outPts[outCnt * 3] = bx; outPts[outCnt * 3 + 1] = by; outPts[outCnt * 3 + 2] = bz;
          outCnt++;
        } else if (aIn && !bIn) {
          const t = Math.abs(by - ay) > 1e-8 ? (boundY - ay) / (by - ay) : 0;
          outPts[outCnt * 3] = ax + t * (bx - ax);
          outPts[outCnt * 3 + 1] = boundY;
          outPts[outCnt * 3 + 2] = az + t * (bz - az);
          outCnt++;
        } else if (!aIn && bIn) {
          const t = Math.abs(by - ay) > 1e-8 ? (boundY - ay) / (by - ay) : 0;
          outPts[outCnt * 3] = ax + t * (bx - ax);
          outPts[outCnt * 3 + 1] = boundY;
          outPts[outCnt * 3 + 2] = az + t * (bz - az);
          outCnt++;
          outPts[outCnt * 3] = bx; outPts[outCnt * 3 + 1] = by; outPts[outCnt * 3 + 2] = bz;
          outCnt++;
        }
      }
      return outCnt;
    }

    closestPointOnWallBandXZ(px, pz, t, yLow, yHigh, out) {
      const b0 = this._clipBuf0;
      const b1 = this._clipBuf1;
      const b2 = this._clipBuf2;
      b0[0] = t.ax; b0[1] = t.ay; b0[2] = t.az;
      b0[3] = t.bx; b0[4] = t.by; b0[5] = t.bz;
      b0[6] = t.cx; b0[7] = t.cy; b0[8] = t.cz;

      const n1 = this.clipPolyPlaneY(b0, 3, yLow, true, b1);
      const n2 = this.clipPolyPlaneY(b1, n1, yHigh, false, b2);
      if (n2 < 2) return 1e18;

      let bestX = b2[0], bestZ = b2[2], bestDistSq = 1e18;
      let posSign = 0, negSign = 0;
      const c = this._cp;
      for (let i = 0; i < n2; i++) {
        const j = (i + 1) % n2;
        const ax = b2[i * 3], az = b2[i * 3 + 2];
        const bx = b2[j * 3], bz = b2[j * 3 + 2];
        if (n2 >= 3) {
          const cp = (bx - ax) * (pz - az) - (bz - az) * (px - ax);
          if (cp > 1e-6) posSign++;
          else if (cp < -1e-6) negSign++;
        }
        this.closestPointOnSegment2D(px, pz, ax, az, bx, bz, c);
        const dx = px - c.x, dz = pz - c.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestX = c.x;
          bestZ = c.z;
        }
      }

      if (n2 >= 3 && (posSign === 0 || negSign === 0)) {
        out.x = px;
        out.z = pz;
        return 0;
      }
      out.x = bestX;
      out.z = bestZ;
      return bestDistSq;
    }

    hasWallOverlapAt(px, pz, yLow, yHigh, r) {
      const rSq = r * r;
      const pt = this._v0;
      const minGx = Math.floor((px - r) / CELL_SIZE);
      const maxGx = Math.floor((px + r) / CELL_SIZE);
      const minGz = Math.floor((pz - r) / CELL_SIZE);
      const maxGz = Math.floor((pz + r) / CELL_SIZE);
      const stampId = ++this.rayStampId;

      for (let gx = minGx; gx <= maxGx; gx++) {
        for (let gz = minGz; gz <= maxGz; gz++) {
          const bucket = this.grid.get(this.cellKey(gx, gz));
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            const ti = bucket[i];
            if (this.rayStamp[ti] === stampId) continue;
            this.rayStamp[ti] = stampId;

            const t = this.tris[ti];
            if (!t.isWall) continue;
            if (t.maxY <= yLow || t.minY >= yHigh) continue;
            if (px + r < t.minX || px - r > t.maxX || pz + r < t.minZ || pz - r > t.maxZ) continue;

            if (this.closestPointOnWallBandXZ(px, pz, t, yLow, yHigh, pt) < rSq) {
              return true;
            }
          }
        }
      }
      return false;
    }

    resolveCollision(pos, radius, height) {
      const r = radius || 0.27;
      const h = height || 1.52;
      const b = this.mapBounds;

      // 1. Keep strictly inside map boundaries
      pos.x = clamp(pos.x, b.minX + r, b.maxX - r);
      pos.z = clamp(pos.z, b.minZ + r, b.maxZ - r);

      const feetStep = pos.y + STEP_CLEARANCE;
      const headTop = pos.y + h - 0.14;

      // 2. Push horizontally ONLY out of wall slices actually intersecting [feetStep..headTop]
      const pt = this._v0;
      for (let pass = 0; pass < 3; pass++) {
        const minGx = Math.floor((pos.x - r) / CELL_SIZE);
        const maxGx = Math.floor((pos.x + r) / CELL_SIZE);
        const minGz = Math.floor((pos.z - r) / CELL_SIZE);
        const maxGz = Math.floor((pos.z + r) / CELL_SIZE);

        const stampId = ++this.rayStampId;
        for (let gx = minGx; gx <= maxGx; gx++) {
          for (let gz = minGz; gz <= maxGz; gz++) {
            const bucket = this.grid.get(this.cellKey(gx, gz));
            if (!bucket) continue;
            for (let i = 0; i < bucket.length; i++) {
              const ti = bucket[i];
              if (this.rayStamp[ti] === stampId) continue;
              this.rayStamp[ti] = stampId;

              const t = this.tris[ti];
              if (!t.isWall) continue;
              if (t.maxY <= feetStep || t.minY >= headTop) continue;
              if (pos.x + r < t.minX || pos.x - r > t.maxX || pos.z + r < t.minZ || pos.z - r > t.maxZ) continue;

              const dSq = this.closestPointOnWallBandXZ(pos.x, pos.z, t, feetStep, headTop, pt);
              if (dSq < r * r) {
                const dx = pos.x - pt.x;
                const dz = pos.z - pt.z;
                const d = Math.hypot(dx, dz);
                if (d > 1e-5) {
                  const push = (r - d) / d;
                  pos.x += dx * push;
                  pos.z += dz * push;
                } else {
                  const nLen = Math.hypot(t.nx, t.nz);
                  if (nLen > 1e-5) {
                    pos.x += (t.nx / nLen) * r;
                    pos.z += (t.nz / nLen) * r;
                  }
                }
              }
            }
          }
        }
      }

      // Re-clamp outer boundaries after wall push
      pos.x = clamp(pos.x, b.minX + r, b.maxX - r);
      pos.z = clamp(pos.z, b.minZ + r, b.maxZ - r);

      // 3. Rigid Ceiling / Overhead Roof Clamp (prevents jumping through house ceilings without sinking below floor)
      const cMinGx = Math.floor((pos.x - 0.22) / CELL_SIZE);
      const cMaxGx = Math.floor((pos.x + 0.22) / CELL_SIZE);
      const cMinGz = Math.floor((pos.z - 0.22) / CELL_SIZE);
      const cMaxGz = Math.floor((pos.z + 0.22) / CELL_SIZE);
      const ceilStamp = ++this.rayStampId;
      let minCeilY = 1e9;

      for (let gx = cMinGx; gx <= cMaxGx; gx++) {
        for (let gz = cMinGz; gz <= cMaxGz; gz++) {
          const bucket = this.grid.get(this.cellKey(gx, gz));
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            const ti = bucket[i];
            if (this.rayStamp[ti] === ceilStamp) continue;
            this.rayStamp[ti] = ceilStamp;

            const t = this.tris[ti];
            if (!t.isCeiling) continue;
            if (t.maxY < pos.y + 1.15 || t.minY > pos.y + h + 0.25) continue;
            if (pos.x < t.minX || pos.x > t.maxX || pos.z < t.minZ || pos.z > t.maxZ) continue;

            const ceilY = this.triHeightAt(t, pos.x, pos.z);
            if (ceilY !== null && ceilY > pos.y + 1.15 && ceilY < pos.y + h + 0.02 && ceilY < minCeilY) {
              minCeilY = ceilY;
            }
          }
        }
      }
      if (minCeilY < 1e8) {
        const maxAllowedY = minCeilY - h - 0.02;
        if (maxAllowedY >= this.minPlayableFloorY - 0.05) {
          pos.y = Math.min(pos.y, maxAllowedY);
        }
      }

      // 4. Keep strictly on the white playable arena surface (pull back from lower grass skirts)
      if (!this.isOnPlayableWhiteArea(pos.x, pos.z, pos.y)) {
        const radii = [0.6, 1.3, 2.2];
        let recovered = false;
        for (let ri = 0; ri < radii.length && !recovered; ri++) {
          const rad = radii[ri];
          for (let a = 0; a < 12; a++) {
            const ang = (a / 12) * Math.PI * 2;
            const cx = pos.x + Math.cos(ang) * rad;
            const cz = pos.z + Math.sin(ang) * rad;
            if (this.isOnPlayableWhiteArea(cx, cz, pos.y)) {
              pos.x = cx;
              pos.z = cz;
              recovered = true;
              break;
            }
          }
        }
      }

      // 5. Vertical floor failsafe
      if (pos.y < b.minY) pos.y = b.minY;
    }

    /* ==========================================================================
       FAST 2D DDA + MOLLER-TRUMBORE RAYCAST FOR BULLETS, CAMERA & AI LINE-OF-SIGHT
    ========================================================================== */
    intersectAABB(origin, dir, box) {
      let tmin = 0;
      let tmax = 1e9;
      const axes = [
        [origin.x, dir.x, box.minX, box.maxX],
        [origin.y, dir.y, box.minY, box.maxY],
        [origin.z, dir.z, box.minZ, box.maxZ]
      ];
      for (let i = 0; i < 3; i++) {
        const [o, d, bmin, bmax] = axes[i];
        if (Math.abs(d) < 1e-8) {
          if (o < bmin || o > bmax) return null;
        } else {
          let t1 = (bmin - o) / d;
          let t2 = (bmax - o) / d;
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
          if (t1 > tmin) tmin = t1;
          if (t2 < tmax) tmax = t2;
          if (tmin > tmax) return null;
        }
      }
      return tmin > 0 ? tmin : null;
    }

    intersectTri(origin, dir, t, maxDist) {
      const v0 = this._v0.set(t.ax, t.ay, t.az);
      const e1 = this._e1.set(t.bx - t.ax, t.by - t.ay, t.bz - t.az);
      const e2 = this._e2.set(t.cx - t.ax, t.cy - t.ay, t.cz - t.az);
      const pvec = this._pvec.crossVectors(dir, e2);
      const det = e1.dot(pvec);
      if (Math.abs(det) < EPS) return null;
      const invDet = 1.0 / det;
      const tvec = this._tvec.subVectors(origin, v0);
      const u = tvec.dot(pvec) * invDet;
      if (u < -0.001 || u > 1.001) return null;
      const qvec = this._qvec.crossVectors(tvec, e1);
      const v = dir.dot(qvec) * invDet;
      if (v < -0.001 || u + v > 1.001) return null;
      const dist = e2.dot(qvec) * invDet;
      if (dist > 0.02 && dist < maxDist) return dist;
      return null;
    }

    raycastWorldDistance(origin, dir, maxRange) {
      let best = maxRange;
      if (!this.rayStamp || maxRange <= 0.01) return best;

      // Exact Amanatides-Woo 2D XZ grid traversal
      let gx = Math.floor(origin.x / CELL_SIZE);
      let gz = Math.floor(origin.z / CELL_SIZE);
      const endX = origin.x + dir.x * maxRange;
      const endZ = origin.z + dir.z * maxRange;
      const endGx = Math.floor(endX / CELL_SIZE);
      const endGz = Math.floor(endZ / CELL_SIZE);

      const stepX = dir.x > 0 ? 1 : (dir.x < 0 ? -1 : 0);
      const stepZ = dir.z > 0 ? 1 : (dir.z < 0 ? -1 : 0);

      const tDeltaX = stepX !== 0 ? CELL_SIZE / Math.abs(dir.x) : 1e9;
      const tDeltaZ = stepZ !== 0 ? CELL_SIZE / Math.abs(dir.z) : 1e9;

      const nextBoundX = (gx + (stepX > 0 ? 1 : 0)) * CELL_SIZE;
      const nextBoundZ = (gz + (stepZ > 0 ? 1 : 0)) * CELL_SIZE;
      let tMaxX = stepX !== 0 ? Math.max(0, (nextBoundX - origin.x) / dir.x) : 1e9;
      let tMaxZ = stepZ !== 0 ? Math.max(0, (nextBoundZ - origin.z) / dir.z) : 1e9;

      const stampId = ++this.rayStampId;
      const minRayY = Math.min(origin.y, origin.y + dir.y * maxRange) - 0.5;
      const maxRayY = Math.max(origin.y, origin.y + dir.y * maxRange) + 0.5;

      for (let iter = 0; iter < 64; iter++) {
        const bucket = this.grid.get(this.cellKey(gx, gz));
        if (bucket) {
          for (let i = 0; i < bucket.length; i++) {
            const ti = bucket[i];
            if (this.rayStamp[ti] === stampId) continue;
            this.rayStamp[ti] = stampId;

            const t = this.tris[ti];
            if (t.isFoliage) continue;
            if (t.maxY < minRayY || t.minY > maxRayY) continue;
            const d = this.intersectTri(origin, dir, t, best);
            if (d !== null && d < best) best = d;
          }
        }

        if (gx === endGx && gz === endGz) break;
        const curT = Math.min(tMaxX, tMaxZ);
        if (curT >= best) break;

        if (tMaxX < tMaxZ) {
          tMaxX += tDeltaX;
          gx += stepX;
        } else {
          tMaxZ += tDeltaZ;
          gz += stepZ;
        }
      }

      return best;
    }

    hasLineOfSight(from, to) {
      const d = this._dir.subVectors(to, from);
      const dist = d.length();
      if (dist < 0.15) return true;
      d.divideScalar(dist);
      return this.raycastWorldDistance(from, d, dist - 0.1) >= dist - 0.18;
    }

    /* ==========================================================================
       MAP-SPECIALIZED MULTI-FLOOR AUTO-NAVMESH & PATHFINDER
    ========================================================================== */
    collectNavLayersAt(x, z) {
      const gx = Math.floor(x / CELL_SIZE);
      const gz = Math.floor(z / CELL_SIZE);
      const bucket = this.grid.get(this.cellKey(gx, gz));
      if (!bucket) return null;

      const stampId = ++this.rayStampId;
      const floors = [];
      const ceils = [];
      for (let i = 0; i < bucket.length; i++) {
        const ti = bucket[i];
        if (this.rayStamp[ti] === stampId) continue;
        this.rayStamp[ti] = stampId;

        const t = this.tris[ti];
        if (x < t.minX || x > t.maxX || z < t.minZ || z > t.maxZ) continue;
        const hy = this.triHeightAt(t, x, z);
        if (hy === null) continue;
        if (t.isWalkable && hy >= this.minPlayableFloorY && hy < 12.0) floors.push(hy);
        if (t.isCeiling && hy > this.minPlayableFloorY + 0.25) ceils.push(hy);
      }
      if (!floors.length) return null;

      floors.sort((a, b) => a - b);
      const layers = [];
      for (let i = 0; i < floors.length; i++) {
        const h = floors[i];
        if (!layers.length || h - layers[layers.length - 1] > 1.35) {
          layers.push(h);
        }
      }
      return { layers, ceils };
    }

    findWalkableFloorNear(x, z, targetY) {
      const gx = Math.floor(x / CELL_SIZE);
      const gz = Math.floor(z / CELL_SIZE);
      const bucket = this.grid.get(this.cellKey(gx, gz));
      if (!bucket) return null;

      let best = null;
      let bestDiff = 1.15;
      for (let i = 0; i < bucket.length; i++) {
        const t = this.tris[bucket[i]];
        if (!t.isWalkable) continue;
        if (x < t.minX || x > t.maxX || z < t.minZ || z > t.maxZ) continue;
        const hy = this.triHeightAt(t, x, z);
        if (hy !== null && hy >= this.minPlayableFloorY) {
          const d = Math.abs(hy - targetY);
          if (d < bestDiff) {
            bestDiff = d;
            best = hy;
          }
        }
      }
      return best;
    }

    buildAutoNavMesh(startX, startZ) {
      const b = this.mapBounds;
      const rawNodes = [];
      const step = 1.6;

      for (let z = b.minZ + 1.2; z <= b.maxZ - 1.2; z += step) {
        for (let x = b.minX + 1.2; x <= b.maxX - 1.2; x += step) {
          const info = this.collectNavLayersAt(x, z);
          if (!info) continue;
          const { layers, ceils } = info;
          for (let li = 0; li < layers.length; li++) {
            const ly = layers[li];
            let blockedHead = false;
            let hasRoof = false;
            for (let ci = 0; ci < ceils.length; ci++) {
              const cy = ceils[ci];
              if (cy > ly + 0.50 && cy < ly + 1.44) {
                blockedHead = true;
                break;
              }
              if (cy >= ly + 1.44) hasRoof = true;
            }
            if (blockedHead) continue;
            if (this.hasWallOverlapAt(x, z, ly + 0.48, ly + 1.36, 0.22)) continue;
            rawNodes.push({ x, y: ly, z, indoor: hasRoof, upper: ly >= 1.8 });
          }
        }
      }

      const N = rawNodes.length;
      if (!N) return;

      const rawAdj = new Array(N);
      for (let i = 0; i < N; i++) rawAdj[i] = [];

      // Bucket nodes by coarse 3m cells so neighbor linking runs in O(N)
      const nBuckets = new Map();
      for (let i = 0; i < N; i++) {
        const key = this.cellKey(Math.floor(rawNodes[i].x / 3.0), Math.floor(rawNodes[i].z / 3.0));
        let arr = nBuckets.get(key);
        if (!arr) { arr = []; nBuckets.set(key, arr); }
        arr.push(i);
      }

      for (let i = 0; i < N; i++) {
        const ni = rawNodes[i];
        const cx = Math.floor(ni.x / 3.0);
        const cz = Math.floor(ni.z / 3.0);
        for (let ox = -1; ox <= 1; ox++) {
          for (let oz = -1; oz <= 1; oz++) {
            const cell = nBuckets.get(this.cellKey(cx + ox, cz + oz));
            if (!cell) continue;
            for (let k = 0; k < cell.length; k++) {
              const j = cell[k];
              if (j <= i) continue;
              const nj = rawNodes[j];
              const dx = nj.x - ni.x;
              const dz = nj.z - ni.z;
              const dxz = Math.hypot(dx, dz);
              if (dxz > 2.75 || Math.abs(nj.y - ni.y) > 1.85) continue;

              let ok = true;
              for (let s = 1; s <= 3; s++) {
                const f = s * 0.25;
                const mx = ni.x + dx * f;
                const my = ni.y + (nj.y - ni.y) * f;
                const mz = ni.z + dz * f;
                const fl = this.findWalkableFloorNear(mx, mz, my);
                if (fl === null || this.hasWallOverlapAt(mx, mz, fl + 0.48, fl + 1.36, 0.19)) {
                  ok = false;
                  break;
                }
              }
              if (ok) {
                rawAdj[i].push(j);
                rawAdj[j].push(i);
              }
            }
          }
        }
      }

      // Prune to main connected arena reachable from startX/startZ (doorways, houses, stairs, terraces)
      let startIdx = 0;
      let bestStartD = Infinity;
      for (let i = 0; i < N; i++) {
        const n = rawNodes[i];
        const d = (n.x - startX) * (n.x - startX) + (n.z - startZ) * (n.z - startZ) + n.y * n.y;
        if (d < bestStartD) {
          bestStartD = d;
          startIdx = i;
        }
      }

      const visited = new Uint8Array(N);
      const queue = [startIdx];
      visited[startIdx] = 1;
      for (let head = 0; head < queue.length; head++) {
        const u = queue[head];
        const nb = rawAdj[u];
        for (let i = 0; i < nb.length; i++) {
          const v = nb[i];
          if (!visited[v]) {
            visited[v] = 1;
            queue.push(v);
          }
        }
      }

      const remap = new Int32Array(N).fill(-1);
      for (let i = 0; i < queue.length; i++) {
        remap[queue[i]] = i;
      }

      this.waypoints = new Array(queue.length);
      this.wpEdges = new Array(queue.length);
      this.indoorWaypoints = [];
      this.upperWaypoints = [];
      this.outdoorWaypoints = [];

      for (let i = 0; i < queue.length; i++) {
        const oldIdx = queue[i];
        const rn = rawNodes[oldIdx];
        this.waypoints[i] = new THREE.Vector3(rn.x, rn.y, rn.z);
        this.wpEdges[i] = rawAdj[oldIdx].map(oldNb => remap[oldNb]).filter(x => x >= 0);
        if (rn.indoor) this.indoorWaypoints.push(i);
        else this.outdoorWaypoints.push(i);
        if (rn.upper) this.upperWaypoints.push(i);
      }

      if (this.controlPoints.length) {
        this.cpWaypoints = this.controlPoints.map((cp) => {
          const near = [];
          for (let i = 0; i < this.waypoints.length; i++) {
            const w = this.waypoints[i];
            const dSq = (w.x - cp.x) * (w.x - cp.x) + (w.z - cp.z) * (w.z - cp.z);
            if (dSq <= cp.radius * cp.radius && Math.abs(w.y - cp.y) < 1.6) {
              near.push(i);
            }
          }
          if (!near.length) near.push(this.getNearestWaypointIndex(cp.pos));
          return near;
        });
      }
    }

    getNearestWaypointIndex(pos) {
      let bestIdx = 0;
      let bestDistSq = Infinity;
      for (let i = 0; i < this.waypoints.length; i++) {
        const wp = this.waypoints[i];
        const dx = pos.x - wp.x;
        const dy = (pos.y - wp.y) * 1.8;
        const dz = pos.z - wp.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
      return bestIdx;
    }

    findPath(startIdx, goalIdx) {
      const n = this.waypoints.length;
      if (!n) return [0];
      const s = clamp(startIdx, 0, n - 1);
      const g = clamp(goalIdx, 0, n - 1);
      if (s === g) return [g];

      const visited = new Uint8Array(n);
      const parent = new Int32Array(n).fill(-1);
      const queue = [s];
      visited[s] = 1;

      let found = false;
      for (let head = 0; head < queue.length; head++) {
        const cur = queue[head];
        if (cur === g) { found = true; break; }
        const neighbors = this.wpEdges[cur] || [];
        for (let i = 0; i < neighbors.length; i++) {
          const nb = neighbors[i];
          if (!visited[nb]) {
            visited[nb] = 1;
            parent[nb] = cur;
            queue.push(nb);
          }
        }
      }

      if (!found) return [g];
      const rev = [];
      let cur = g;
      while (cur !== -1 && cur !== s) {
        rev.push(cur);
        cur = parent[cur];
      }
      rev.reverse();
      return rev.length ? rev : [g];
    }

    getNextWaypoint(currentIdx, goalIdx) {
      const p = this.findPath(currentIdx, goalIdx);
      return p.length ? p[0] : goalIdx;
    }
  }

  window.NeonStrike = window.NeonStrike || {};
  window.NeonStrike.MapBuilder = MapBuilder;
})();
