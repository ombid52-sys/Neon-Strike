/* 3D Weapon & Heavily Armored Operator Model Factory + Analytical Arm IK */
(() => {
  'use strict';
  const ns = (window.NeonStrike = window.NeonStrike || {});
  const { GAME_CONFIG } = ns;

  class ModelFactory {
      constructor(textures) {
        this.textures = textures;
        this.externalTemplates = {};
        this.weaponTemplates = {};
        this.mapTemplates = {};
        this._mapCallbacks = {};
        this._preloadStarted = false;
      }

      isMapReady(modelKey) {
        return !!(this.mapTemplates && this.mapTemplates[modelKey]);
      }

      whenMapReady(modelKey, cb) {
        if (typeof cb !== 'function') return;
        if (this.isMapReady(modelKey)) { cb(); return; }
        if (!this._mapCallbacks[modelKey]) this._mapCallbacks[modelKey] = [];
        this._mapCallbacks[modelKey].push(cb);
      }

      instantiateMapGLB(modelKey) {
        const tpl = this.mapTemplates[modelKey];
        if (!tpl) return null;
        const clone = tpl.clone(true);
        clone.traverse((n) => {
          if (!n.isMesh) return;
          const nl = ((n.name || '') + ' ' + (n.parent && n.parent.name ? n.parent.name : '')).toLowerCase();
          n.receiveShadow = true;
          n.castShadow = !(/plane_27|plane_37|floor00|base_02/.test(nl));
        });
        return clone;
      }

      preloadExternalModels(onReady) {
        if (this._preloadStarted) return;
        this._preloadStarted = true;
        const b64Map = ns.MODEL_B64;
        if (!b64Map || typeof THREE.GLTFLoader !== 'function') return;

        const loader = new THREE.GLTFLoader();
        const keys = Object.keys(b64Map);
        let pendingAll = keys.length;
        let pendingFast = keys.filter(k => !k.startsWith('map_')).length;
        let fastNotified = false;
        if (pendingAll === 0) return;

        const finishOne = (key) => {
          pendingAll -= 1;
          if (!key.startsWith('map_')) pendingFast -= 1;
          if (!fastNotified && pendingFast <= 0) {
            fastNotified = true;
            if (typeof onReady === 'function') onReady();
          } else if (pendingAll <= 0 && !fastNotified && typeof onReady === 'function') {
            fastNotified = true;
            onReady();
          }
        };

        keys.forEach((key) => {
          const b64 = b64Map[key];
          if (!b64) { finishOne(key); return; }
          try {
            const binStr = atob(b64);
            const len = binStr.length;
            const bytes = new Uint8Array(len);
            for (let i = 0; i < len; i++) bytes[i] = binStr.charCodeAt(i);
            loader.parse(
              bytes.buffer,
              '',
              (gltf) => {
                try {
                  if (key.startsWith('gun_')) {
                    this.weaponTemplates[key] = this.prepareWeaponGLB(gltf.scene, key);
                  } else if (key.startsWith('map_')) {
                    this.mapTemplates[key] = this.prepareMapGLB(gltf.scene, key);
                    const cbs = this._mapCallbacks[key];
                    if (cbs && cbs.length) {
                      delete this._mapCallbacks[key];
                      cbs.forEach(fn => { try { fn(); } catch (e) {} });
                    }
                  } else {
                    this.externalTemplates[key] = this.bakeAndAutoRigHumanoidGLB(gltf.scene, key);
                  }
                } catch (err) {
                  console.warn('Model init failed for', key, err);
                }
                finishOne(key);
              },
              (err) => {
                console.warn('GLTF parse error for', key, err);
                finishOne(key);
              }
            );
          } catch (e) {
            console.warn('Decode failed for', key, e);
            finishOne(key);
          }
        });
      }

      prepareWeaponGLB(rawScene) {
        const root = new THREE.Group();
        rawScene.updateMatrixWorld(true);
        rawScene.traverse((n) => {
          if (!n.isMesh || !n.geometry) return;
          const geo = n.geometry.clone();
          geo.applyMatrix4(n.matrixWorld);
          geo.computeVertexNormals();
          geo.userData.sharedGLB = true;
          const origMat = Array.isArray(n.material) ? n.material[0] : n.material;
          const mat = origMat ? origMat.clone() : new THREE.MeshStandardMaterial({ color: 0xcbd5e1 });
          mat.side = THREE.DoubleSide;
          mat.color.setHex(0xffffff);
          mat.roughness = Math.max(0.38, Math.min(0.62, mat.roughness !== undefined ? mat.roughness : 0.45));
          mat.metalness = Math.max(0.15, Math.min(0.40, mat.metalness !== undefined ? mat.metalness : 0.28));
          mat.envMapIntensity = 1.15;
          mat.userData = mat.userData || {};
          mat.userData.sharedGLB = true;
          if (mat.map) {
            mat.map.userData = mat.map.userData || {};
            mat.map.userData.sharedGLB = true;
            if (THREE.sRGBEncoding) mat.map.encoding = THREE.sRGBEncoding;
          }
          const mesh = new THREE.Mesh(geo, mat);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          root.add(mesh);
        });
        return root;
      }

      prepareMapGLB(rawScene) {
        rawScene.traverse((n) => {
          if (!n.isMesh || !n.geometry) return;
          n.geometry.userData = n.geometry.userData || {};
          n.geometry.userData.sharedGLB = true;
          const mats = Array.isArray(n.material) ? n.material : (n.material ? [n.material] : []);
          const nl = ((n.name || '') + ' ' + (n.parent && n.parent.name ? n.parent.name : '')).toLowerCase();
          const isFoliage = /tree|green_tree|mesh_0004|mesh_0002|mesh_0001|mesh_0014/.test(nl);
          mats.forEach((mat) => {
            if (!mat) return;
            mat.side = THREE.DoubleSide;
            ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'].forEach((prop) => {
              const tex = mat[prop];
              if (tex) {
                tex.userData = tex.userData || {};
                tex.userData.sharedGLB = true;
              }
            });
            if (mat.map && THREE.sRGBEncoding) mat.map.encoding = THREE.sRGBEncoding;
            mat.userData = mat.userData || {};
            mat.userData.sharedGLB = true;
            if (isFoliage || (mat.transparent || mat.alphaTest > 0)) {
              mat.transparent = false;
              mat.alphaTest = 0.42;
            } else {
              mat.transparent = false;
              mat.alphaTest = 0.0;
            }
            if (mat.roughness !== undefined) mat.roughness = Math.max(0.56, mat.roughness);
            if (mat.metalness !== undefined) mat.metalness = Math.min(0.26, mat.metalness);
            mat.envMapIntensity = 0.92;
          });
          n.receiveShadow = true;
          n.castShadow = !(/plane_27|plane_37|floor00|base_02/.test(nl));
        });
        return rawScene;
      }

      bakeAndAutoRigHumanoidGLB(rawScene, modelKey) {
        rawScene.updateMatrixWorld(true);
        const box = new THREE.Box3();
        const tmpBox = new THREE.Box3();
        const srcMeshes = [];
        rawScene.traverse((n) => {
          if (n.isMesh && n.geometry && n.geometry.attributes && n.geometry.attributes.position) {
            n.geometry.computeBoundingBox();
            tmpBox.copy(n.geometry.boundingBox).applyMatrix4(n.matrixWorld);
            box.union(tmpBox);
            srcMeshes.push(n);
          }
        });

        const height = Math.max(0.01, box.max.y - box.min.y);
        const targetHeight = 1.84;
        const scale = targetHeight / height;
        const cx = (box.min.x + box.max.x) * 0.5;
        const cz = (box.min.z + box.max.z) * 0.5;
        const stdMat = new THREE.Matrix4()
          .makeTranslation(-cx * scale, -box.min.y * scale, -cz * scale)
          .multiply(new THREE.Matrix4().makeScale(scale, scale, scale));

        // Measure A-pose arm axis, chest front Z, and leg splay from 1.84m-normalized vertices before building bones
        let fitX = 0, fitY = 0, fitXX = 0, fitXY = 0, fitN = 0;
        let chestMaxZ = -1e9;
        let sumLegDx = 0, sumLegDy = 0, legCount = 0;
        const vTmp = new THREE.Vector3();
        const bakedEntries = srcMeshes.map((m) => {
          const worldToStd = new THREE.Matrix4().multiplyMatrices(stdMat, m.matrixWorld);
          const geo = m.geometry.clone();
          geo.applyMatrix4(worldToStd);
          geo.computeVertexNormals();
          geo.computeBoundingBox();
          geo.computeBoundingSphere();
          geo.userData.sharedGLB = true;

          const pos = geo.attributes.position;
          for (let i = 0; i < pos.count; i++) {
            vTmp.fromBufferAttribute(pos, i);
            const ax = Math.abs(vTmp.x);
            if (ax > 0.25 && vTmp.y > 0.90 && vTmp.y < 1.52 && (ax > 0.30 || vTmp.y > 1.22)) {
              fitX += ax;
              fitY += vTmp.y;
              fitXX += ax * ax;
              fitXY += ax * vTmp.y;
              fitN += 1;
            }
            if (ax < 0.15 && vTmp.y > 1.20 && vTmp.y < 1.48 && vTmp.z > chestMaxZ) {
              chestMaxZ = vTmp.z;
            }
            if (vTmp.y > 0.14 && vTmp.y < 0.65 && ax > 0.03 && ax < 0.34) {
              sumLegDx += (ax - 0.105);
              sumLegDy += (0.92 - vTmp.y);
              legCount += 1;
            }
          }

          const origMat = Array.isArray(m.material) ? m.material[0] : m.material;
          const cleanMat = origMat ? origMat.clone() : new THREE.MeshStandardMaterial({ color: 0xcbd5e1 });
          cleanMat.side = THREE.DoubleSide;
          cleanMat.skinning = true;
          ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'].forEach((prop) => {
            const tex = cleanMat[prop];
            if (tex) {
              tex.userData = tex.userData || {};
              tex.userData.sharedGLB = true;
            }
          });
          if (cleanMat.map && THREE.sRGBEncoding) {
            cleanMat.map.encoding = THREE.sRGBEncoding;
          }

          const nameLower = ((m.name || '') + ' ' + (cleanMat.name || '')).toLowerCase();
          const isHair = /hair|lash/.test(nameLower);
          if (isHair) {
            cleanMat.transparent = false;
            cleanMat.alphaTest = 0.25;
          } else {
            cleanMat.transparent = false;
            cleanMat.alphaTest = 0.0;
          }
          if (cleanMat.metalness !== undefined) cleanMat.metalness = Math.min(0.28, cleanMat.metalness);
          if (cleanMat.roughness !== undefined) cleanMat.roughness = Math.max(0.46, cleanMat.roughness);
          cleanMat.envMapIntensity = 1.05;

          return {
            name: m.name || 'part',
            matName: cleanMat.name || '',
            geo,
            mat: cleanMat,
            isHeadMicro: /teef|hair|eye|mouth|lash/.test(nameLower)
          };
        });

        let armAngle = 0.62;
        let armShoulderY = 1.44;
        if (fitN > 24) {
          const meanX = fitX / fitN;
          const meanY = fitY / fitN;
          const slope = (fitXY - fitX * meanY) / Math.max(1e-6, fitXX - fitX * meanX);
          armShoulderY = Math.max(1.36, Math.min(1.52, meanY + slope * (0.175 - meanX)));
          armAngle = Math.max(0.45, Math.min(1.38, Math.atan2(1.0, Math.max(0.1, -slope))));
        }
        const armUx = Math.sin(armAngle);
        const armUy = -Math.cos(armAngle);
        let maxArmAlong = 0;
        let sumArmZ = 0;
        let armZCount = 0;
        bakedEntries.forEach((entry) => {
          const pAttr = entry.geo.attributes.position;
          for (let i = 0; i < pAttr.count; i++) {
            vTmp.fromBufferAttribute(pAttr, i);
            if (Math.abs(vTmp.x) > 0.22 && vTmp.y > 0.72 && vTmp.y < 1.58) {
              const along = (Math.abs(vTmp.x) - 0.175) * armUx + (vTmp.y - armShoulderY) * armUy;
              if (along > maxArmAlong) maxArmAlong = along;
              if (along > 0.08 && along < 0.36) {
                sumArmZ += vTmp.z;
                armZCount += 1;
              }
            }
          }
        });
        const upperLen = maxArmAlong > 0.44 ? Math.max(0.21, Math.min(0.28, (maxArmAlong - 0.090) * 0.425)) : 0.25;
        const foreLen = maxArmAlong > 0.44 ? Math.max(0.24, Math.min(0.39, maxArmAlong - 0.090 - upperLen)) : 0.34;
        const armCenterZ = armZCount > 8 ? Math.max(-0.11, Math.min(0.02, sumArmZ / armZCount)) : -0.04;
        const chestFrontZ = chestMaxZ > 0 ? Math.max(0.12, Math.min(0.22, chestMaxZ)) : 0.14;
        const fingerAlongStart = upperLen + foreLen + 0.012;
        const bindHipSplay = legCount > 12
          ? Math.max(0, Math.min(0.16, Math.atan2(Math.max(0, sumLegDx / legCount), Math.max(0.15, sumLegDy / legCount))))
          : 0;

        // 15-bone humanoid skeleton: +Z facing => -X is anatomical RIGHT, +X is anatomical LEFT; fitted shoulder Y/Z + finger curl bones
        const templateGroup = new THREE.Group();
        const hipsBone = new THREE.Bone(); hipsBone.name = 'hipsBone'; hipsBone.position.set(0, 0.94, 0);
        const torsoBone = new THREE.Bone(); torsoBone.name = 'torsoBone'; torsoBone.position.set(0, 0.08, 0);
        const headBone = new THREE.Bone(); headBone.name = 'headBone'; headBone.position.set(0, 0.52, 0);

        const shoulderR = new THREE.Bone(); shoulderR.name = 'shoulderR'; shoulderR.position.set(-0.175, armShoulderY - 1.02, armCenterZ); shoulderR.rotation.z = -armAngle;
        const elbowR = new THREE.Bone(); elbowR.name = 'elbowR'; elbowR.rotation.order = 'XYZ'; elbowR.position.set(0, -upperLen, 0);
        const fingersR = new THREE.Bone(); fingersR.name = 'fingersR'; fingersR.position.set(0, -(fingerAlongStart - upperLen), 0);
        const shoulderL = new THREE.Bone(); shoulderL.name = 'shoulderL'; shoulderL.position.set(0.175, armShoulderY - 1.02, armCenterZ); shoulderL.rotation.z = armAngle;
        const elbowL = new THREE.Bone(); elbowL.name = 'elbowL'; elbowL.rotation.order = 'XYZ'; elbowL.position.set(0, -upperLen, 0);
        const fingersL = new THREE.Bone(); fingersL.name = 'fingersL'; fingersL.position.set(0, -(fingerAlongStart - upperLen), 0);

        const hipR = new THREE.Bone(); hipR.name = 'hipR'; hipR.position.set(-0.105, -0.02, 0);
        const kneeR = new THREE.Bone(); kneeR.name = 'kneeR'; kneeR.position.set(0, -0.45, 0);
        const ankleR = new THREE.Bone(); ankleR.name = 'ankleR'; ankleR.position.set(0, -0.42, 0);

        const hipL = new THREE.Bone(); hipL.name = 'hipL'; hipL.position.set(0.105, -0.02, 0);
        const kneeL = new THREE.Bone(); kneeL.name = 'kneeL'; kneeL.position.set(0, -0.45, 0);
        const ankleL = new THREE.Bone(); ankleL.name = 'ankleL'; ankleL.position.set(0, -0.42, 0);

        templateGroup.add(hipsBone);
        hipsBone.add(torsoBone, hipR, hipL);
        torsoBone.add(headBone, shoulderR, shoulderL);
        shoulderR.add(elbowR); elbowR.add(fingersR);
        shoulderL.add(elbowL); elbowL.add(fingersL);
        hipR.add(kneeR); kneeR.add(ankleR);
        hipL.add(kneeL); kneeL.add(ankleL);

        const bones = [
          hipsBone, torsoBone, headBone,
          shoulderR, elbowR, shoulderL, elbowL,
          hipR, kneeR, ankleR, hipL, kneeL, ankleL,
          fingersR, fingersL
        ];
        templateGroup.updateMatrixWorld(true);
        const skeleton = new THREE.Skeleton(bones);
        skeleton.calculateInverses();

        const smoothstep = (e0, e1, x) => {
          const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
          return t * t * (3 - 2 * t);
        };

        bakedEntries.forEach((entry) => {
          const geo = entry.geo;
          const pos = geo.attributes.position;
          const vCount = pos.count;
          const skinIndices = new Uint16Array(vCount * 4);
          const skinWeights = new Float32Array(vCount * 4);

          for (let i = 0; i < vCount; i++) {
            const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
            const absX = Math.abs(vx);
            const isRight = vx < 0;

            let i0 = 1, w0 = 1, i1 = 0, w1 = 0, i2 = 0, w2 = 0, i3 = 0, w3 = 0;

            // 1. Arms check (deltoid blend -> upper arm -> smooth volume-preserving DQS elbow -> forearm/palm -> curled fingers)
            const alongArm = (absX - 0.175) * armUx + (vy - armShoulderY) * armUy;
            const perpArm = Math.abs((absX - 0.175) * armUy - (vy - armShoulderY) * armUx);
            const armInnerX = vy >= 1.30 ? 0.168 : 0.205;
            const isArmVert = (absX > armInnerX && vy > 0.72 && vy < 1.62 && (alongArm > -0.02 || absX > 0.215) && perpArm < 0.20);

            if (isArmVert) {
              const bUpper = isRight ? 3 : 5;
              const bFore = isRight ? 4 : 6;
              const bFing = isRight ? 13 : 14;
              const topCapEase = 1 - 0.60 * smoothstep(armShoulderY + 0.04, armShoulderY + 0.15, vy);
              const shBlend = Math.max(smoothstep(0.160, 0.230, absX), smoothstep(0.03, 0.12, alongArm)) * topCapEase;
              const elbowT = smoothstep(upperLen - 0.062, upperLen + 0.062, alongArm);
              let finT = smoothstep(fingerAlongStart - 0.014, fingerAlongStart + 0.022, alongArm);
              if (vz > armCenterZ + 0.018 && alongArm < fingerAlongStart + 0.035) finT *= 0.15;
              const armW = shBlend;
              i0 = 1;      w0 = 1 - armW;
              i1 = bUpper; w1 = armW * (1 - elbowT);
              i2 = bFore;  w2 = armW * elbowT * (1 - finT);
              i3 = bFing;  w3 = armW * elbowT * finT;
            } else if (vy >= 1.46) {
              // 2. Neck & Head smooth blend
              const hT = smoothstep(1.46, 1.56, vy);
              i0 = 1; w0 = 1 - hT;
              i1 = 2; w1 = hT;
            } else if (vy <= 0.94) {
              // 3. Pelvis, Thighs, Knees, Shins & Feet
              const bHip = isRight ? 7 : 10;
              const bKnee = isRight ? 8 : 11;
              const bAnk = isRight ? 9 : 12;

              if (vy > 0.84) {
                const legT = 1 - smoothstep(0.84, 0.96, vy);
                i0 = 0; w0 = 1 - legT;
                i1 = bHip; w1 = legT;
              } else if (vy > 0.41) {
                const kT = 1 - smoothstep(0.41, 0.51, vy);
                i0 = bHip; w0 = 1 - kT;
                i1 = bKnee; w1 = kT;
              } else if (vy > 0.06) {
                const aT = 1 - smoothstep(0.06, 0.14, vy);
                i0 = bKnee; w0 = 1 - aT;
                i1 = bAnk; w1 = aT;
              } else {
                i0 = bAnk; w0 = 1;
              }
            } else {
              // 4. Mid Torso & Waist Blend
              const tT = smoothstep(0.92, 1.04, vy);
              i0 = 0; w0 = 1 - tT;
              i1 = 1; w1 = tT;
            }

            const sum = w0 + w1 + w2 + w3 || 1;
            skinIndices[i * 4] = i0;     skinWeights[i * 4] = w0 / sum;
            skinIndices[i * 4 + 1] = i1; skinWeights[i * 4 + 1] = w1 / sum;
            skinIndices[i * 4 + 2] = i2; skinWeights[i * 4 + 2] = w2 / sum;
            skinIndices[i * 4 + 3] = i3; skinWeights[i * 4 + 3] = w3 / sum;
          }

          geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
          geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

          const skinned = new THREE.SkinnedMesh(geo, entry.mat);
          skinned.name = entry.name;
          skinned.userData.matName = entry.matName;
          skinned.castShadow = !entry.isHeadMicro;
          skinned.frustumCulled = false;
          skinned.bind(skeleton, new THREE.Matrix4());
          templateGroup.add(skinned);
        });

        templateGroup.userData.modelKey = modelKey;
        templateGroup.userData.bindHipSplay = bindHipSplay;
        templateGroup.userData.upperLen = upperLen;
        templateGroup.userData.foreLen = foreLen;
        templateGroup.userData.chestFrontZ = chestFrontZ;
        return templateGroup;
      }

      createExternalGLBRig(cCfg, weaponId) {
        const template = this.externalTemplates[cCfg.modelKey];
        const clone = THREE.SkeletonUtils.clone(template);

        clone.traverse((node) => {
          if (!node.isSkinnedMesh) return;
          node.material = node.material.clone();
          node.material.skinning = true;
          ModelFactory.applyDualQuaternionSkinning(node.material);
          node.frustumCulled = false;
          // Preserve each uploaded character model's true native textures and colors
          node.material.color.setHex(0xffffff);
        });

        const hips = clone.getObjectByName('hipsBone');
        const torso = clone.getObjectByName('torsoBone');
        const head = clone.getObjectByName('headBone');
        const rightArm = {
          shoulder: clone.getObjectByName('shoulderR'),
          elbow: clone.getObjectByName('elbowR'),
          fingers: clone.getObjectByName('fingersR')
        };
        const leftArm = {
          shoulder: clone.getObjectByName('shoulderL'),
          elbow: clone.getObjectByName('elbowL'),
          fingers: clone.getObjectByName('fingersL')
        };
        if (rightArm.elbow) rightArm.elbow.rotation.order = 'XYZ';
        if (leftArm.elbow) leftArm.elbow.rotation.order = 'XYZ';
        const rightLeg = {
          hipJoint: clone.getObjectByName('hipR'),
          knee: clone.getObjectByName('kneeR'),
          ankle: clone.getObjectByName('ankleR')
        };
        const leftLeg = {
          hipJoint: clone.getObjectByName('hipL'),
          knee: clone.getObjectByName('kneeL'),
          ankle: clone.getObjectByName('ankleL')
        };

        const weaponMount = new THREE.Group();
        weaponMount.rotation.order = 'YXZ';
        const chestFrontZ = template.userData.chestFrontZ || 0.14;
        weaponMount.position.set(-0.034, 0.190, chestFrontZ + 0.088);
        weaponMount.rotation.set(0.32, 0.92, 0.14);
        torso.add(weaponMount);

        const weaponMesh = this.createWeaponModel(weaponId);
        weaponMount.add(weaponMesh);

        const ud = {
          hips, torso, head,
          rightArm, leftArm,
          rightLeg, leftLeg,
          weaponMount, weaponMesh,
          isExternalGLB: true,
          bindHipSplay: template.userData.bindHipSplay || 0,
          upperLen: template.userData.upperLen || 0.25,
          foreLen: template.userData.foreLen || 0.34,
          chestFrontZ,
          characterId: cCfg.id,
          weaponId
        };
        ModelFactory.solveRigArms(ud, false, false);
        clone.userData = ud;
        return clone;
      }

      createWeaponModel(weaponId) {
        const wCfg = GAME_CONFIG.WEAPONS.find(w => w.id === weaponId) || GAME_CONFIG.WEAPONS[0];
        const group = new THREE.Group();

        const tpl = wCfg.modelKey ? this.weaponTemplates[wCfg.modelKey] : null;
        if (tpl) {
          tpl.children.forEach((child) => {
            if (!child.isMesh) return;
            const m = new THREE.Mesh(child.geometry, child.material);
            m.castShadow = true;
            m.receiveShadow = true;
            group.add(m);
          });
        } else {
          // Minimal placeholder while GLB weapons finish parsing
          const fallbackMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.45, roughness: 0.48 });
          const body = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.72, 10), fallbackMat);
          body.rotation.x = Math.PI / 2;
          body.position.set(0, 0.02, 0.16);
          group.add(body);
        }

        const mz = wCfg.muzzle || [0, 0.05, 0.60];
        const muzzlePoint = new THREE.Object3D();
        muzzlePoint.position.set(mz[0], mz[1], mz[2]);
        group.add(muzzlePoint);

        const flashMat = new THREE.MeshBasicMaterial({
          color: 0xfff3b0, transparent: true, opacity: 0.92, depthWrite: false
        });
        const flash = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), flashMat);
        flash.scale.set(0.8, 0.8, 2.2);
        flash.position.copy(muzzlePoint.position);
        flash.visible = false;
        group.add(flash);

        const gR = wCfg.gripRight || [0, -0.048, -0.055];
        const gL = wCfg.gripLeft || [0, 0.004, 0.25];
        const gRel = wCfg.reloadGripLeft || [0, -0.095, 0.14];
        group.userData = {
          muzzlePoint, flash, weaponId: wCfg.id, color: wCfg.color,
          gripRight: new THREE.Vector3(gR[0], gR[1], gR[2]),
          gripLeft: new THREE.Vector3(gL[0], gL[1], gL[2]),
          reloadGripLeft: new THREE.Vector3(gRel[0], gRel[1], gRel[2])
        };
        return group;
      }
      // Inject Dual Quaternion Skinning (Blender Preserve-Volume equivalent) into Three.js vertex shader
      static applyDualQuaternionSkinning(mat) {
        if (!mat || mat.userData._nsDqsApplied) return;
        mat.userData._nsDqsApplied = true;
        mat.customProgramCacheKey = () => 'ns-dqs-v1';
        mat.onBeforeCompile = (shader) => {
          if (!shader.vertexShader.includes('#include <skinning_vertex>')) return;
          shader.vertexShader = shader.vertexShader
            .replace(
              '#include <skinning_pars_vertex>',
              `#include <skinning_pars_vertex>
              #ifdef USE_SKINNING
              vec4 nsMatToQuat(mat4 m, float invS) {
                float m00 = m[0][0] * invS, m10 = m[0][1] * invS, m20 = m[0][2] * invS;
                float m01 = m[1][0] * invS, m11 = m[1][1] * invS, m21 = m[1][2] * invS;
                float m02 = m[2][0] * invS, m12 = m[2][1] * invS, m22 = m[2][2] * invS;
                float trace = m00 + m11 + m22;
                vec4 q;
                if (trace > 0.0) {
                  float s = 0.5 / sqrt(max(1e-6, trace + 1.0));
                  q = vec4((m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s);
                } else if (m00 > m11 && m00 > m22) {
                  float s = 2.0 * sqrt(max(1e-6, 1.0 + m00 - m11 - m22));
                  q = vec4(0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s);
                } else if (m11 > m22) {
                  float s = 2.0 * sqrt(max(1e-6, 1.0 + m11 - m00 - m22));
                  q = vec4((m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s);
                } else {
                  float s = 2.0 * sqrt(max(1e-6, 1.0 + m22 - m00 - m11));
                  q = vec4((m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s);
                }
                return normalize(q);
              }
              vec4 nsTransQuat(vec3 t, vec4 q) {
                return vec4(
                  0.5 * ( t.x * q.w + t.y * q.z - t.z * q.y),
                  0.5 * (-t.x * q.z + t.y * q.w + t.z * q.x),
                  0.5 * ( t.x * q.y - t.y * q.x + t.z * q.w),
                  0.5 * (-t.x * q.x - t.y * q.y - t.z * q.z)
                );
              }
              vec3 nsDqRotate(vec4 q, vec3 v) {
                return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
              }
              #endif`
            )
            .replace(
              '#include <skinbase_vertex>',
              `#include <skinbase_vertex>
              #ifdef USE_SKINNING
                float dqScale = max(1e-5, length(boneMatX[0].xyz));
                float dqInvScale = 1.0 / dqScale;
                vec4 qrX = nsMatToQuat(boneMatX, dqInvScale);
                vec4 qdX = nsTransQuat(boneMatX[3].xyz, qrX);
                vec4 qrY = nsMatToQuat(boneMatY, dqInvScale);
                vec4 qdY = nsTransQuat(boneMatY[3].xyz, qrY);
                vec4 qrZ = nsMatToQuat(boneMatZ, dqInvScale);
                vec4 qdZ = nsTransQuat(boneMatZ[3].xyz, qrZ);
                vec4 qrW = nsMatToQuat(boneMatW, dqInvScale);
                vec4 qdW = nsTransQuat(boneMatW[3].xyz, qrW);

                vec4 dqBlendR = vec4(0.0);
                vec4 dqBlendD = vec4(0.0);
                if (skinWeight.x > 0.0) {
                  dqBlendR += qrX * skinWeight.x;
                  dqBlendD += qdX * skinWeight.x;
                }
                if (skinWeight.y > 0.0) {
                  float sY = dot(dqBlendR, qrY) < 0.0 ? -skinWeight.y : skinWeight.y;
                  dqBlendR += qrY * sY;
                  dqBlendD += qdY * sY;
                }
                if (skinWeight.z > 0.0) {
                  float sZ = dot(dqBlendR, qrZ) < 0.0 ? -skinWeight.z : skinWeight.z;
                  dqBlendR += qrZ * sZ;
                  dqBlendD += qdZ * sZ;
                }
                if (skinWeight.w > 0.0) {
                  float sW = dot(dqBlendR, qrW) < 0.0 ? -skinWeight.w : skinWeight.w;
                  dqBlendR += qrW * sW;
                  dqBlendD += qdW * sW;
                }
                float dqInvLen = 1.0 / max(1e-6, length(dqBlendR));
                dqBlendR *= dqInvLen;
                dqBlendD *= dqInvLen;
              #endif`
            )
            .replace(
              '#include <skinnormal_vertex>',
              `#ifdef USE_SKINNING
                objectNormal = (bindMatrix * vec4(objectNormal, 0.0)).xyz;
                objectNormal = nsDqRotate(dqBlendR, objectNormal);
                objectNormal = normalize((bindMatrixInverse * vec4(objectNormal, 0.0)).xyz);
                #ifdef USE_TANGENT
                  objectTangent = (bindMatrix * vec4(objectTangent, 0.0)).xyz;
                  objectTangent = nsDqRotate(dqBlendR, objectTangent);
                  objectTangent = normalize((bindMatrixInverse * vec4(objectTangent, 0.0)).xyz);
                #endif
              #endif`
            )
            .replace(
              '#include <skinning_vertex>',
              `#ifdef USE_SKINNING
                vec4 skinVertex = bindMatrix * vec4(transformed, 1.0);
                vec3 dqTrans = 2.0 * (dqBlendR.w * dqBlendD.xyz - dqBlendD.w * dqBlendR.xyz + cross(dqBlendR.xyz, dqBlendD.xyz));
                vec3 dqPos = nsDqRotate(dqBlendR, skinVertex.xyz * dqScale) + dqTrans;
                transformed = (bindMatrixInverse * vec4(dqPos, 1.0)).xyz;
              #endif`
            );
        };
      }

      // Zero-GC 2-bone analytical arm IK (XYZ elbow order applies forearm roll before elbow bend)
      static poseArmIK(shoulder, elbow, upperLen, foreLen, targetTorso, poleDir, handRollY = 0) {
        if (!ModelFactory._ikTmp) {
          ModelFactory._ikTmp = {
            d: new THREE.Vector3(),
            dir: new THREE.Vector3(),
            poleProj: new THREE.Vector3(),
            upperVec: new THREE.Vector3(),
            yAxis: new THREE.Vector3(),
            zAxis: new THREE.Vector3(),
            xAxis: new THREE.Vector3(),
            mat: new THREE.Matrix4()
          };
        }
        const t = ModelFactory._ikTmp;
        t.d.subVectors(targetTorso, shoulder.position);
        const rawDist = t.d.length();
        const minD = Math.abs(upperLen - foreLen) + 0.04;
        const maxD = upperLen + foreLen - 0.012;
        const dist = Math.max(minD, Math.min(maxD, rawDist));
        if (rawDist < 1e-5) return;
        t.dir.copy(t.d).multiplyScalar(1 / rawDist);

        const cosAlpha = Math.max(-1, Math.min(1, (upperLen * upperLen + dist * dist - foreLen * foreLen) / (2 * upperLen * dist)));
        const cosBeta = Math.max(-1, Math.min(1, (upperLen * upperLen + foreLen * foreLen - dist * dist) / (2 * upperLen * foreLen)));
        const alpha = Math.acos(cosAlpha);
        const beta = Math.acos(cosBeta);

        // Project elbow pole direction orthogonal to shoulder->wrist chord
        const pdot = t.dir.dot(poleDir);
        t.poleProj.copy(poleDir).addScaledVector(t.dir, -pdot);
        if (t.poleProj.lengthSq() < 1e-5) t.poleProj.set(0, -1, 0);
        else t.poleProj.normalize();

        t.upperVec.copy(t.dir).multiplyScalar(Math.cos(alpha)).addScaledVector(t.poleProj, Math.sin(alpha)).normalize();
        t.yAxis.copy(t.upperVec).negate();
        const udot = t.dir.dot(t.upperVec);
        t.zAxis.copy(t.dir).addScaledVector(t.upperVec, -udot);
        if (t.zAxis.lengthSq() < 1e-5) t.zAxis.set(0, 0, 1);
        else t.zAxis.normalize();
        t.xAxis.crossVectors(t.yAxis, t.zAxis).normalize();

        t.mat.makeBasis(t.xAxis, t.yAxis, t.zAxis);
        shoulder.quaternion.setFromRotationMatrix(t.mat);
        elbow.rotation.order = 'XYZ';
        elbow.rotation.set(-(Math.PI - beta), handRollY, 0);
      }

      static solveRigArms(ud, reloading = false, oneHanded = false) {
        if (!ud || !ud.weaponMount || !ud.weaponMesh || !ud.rightArm || !ud.leftArm) return;
        const wUd = ud.weaponMesh.userData;
        if (!wUd || !wUd.gripRight || !wUd.gripLeft) return;
        if (!ModelFactory._solveTmp) {
          ModelFactory._solveTmp = {
            qMount: new THREE.Quaternion(),
            tgtR: new THREE.Vector3(),
            tgtL: new THREE.Vector3(),
            poleR: new THREE.Vector3(-0.56, -0.68, -0.48),
            poleL: new THREE.Vector3(0.48, -0.76, -0.42),
            poleHipR: new THREE.Vector3(-0.42, -0.35, -0.62)
          };
        }
        const s = ModelFactory._solveTmp;
        const upperLen = ud.upperLen || 0.25;
        const foreLen = ud.foreLen || 0.34;
        s.qMount.setFromEuler(ud.weaponMount.rotation);

        s.tgtR.copy(wUd.gripRight).applyQuaternion(s.qMount).add(ud.weaponMount.position);
        ModelFactory.poseArmIK(ud.rightArm.shoulder, ud.rightArm.elbow, upperLen, foreLen, s.tgtR, oneHanded ? s.poleHipR : s.poleR, -0.45);
        if (ud.rightArm.fingers) ud.rightArm.fingers.rotation.set(0, 0, 1.28);

        if (oneHanded) {
          // Confident flared-at-side hero off-arm exposing chest rig & articulated gloved hand
          ud.leftArm.shoulder.rotation.set(-0.05, -0.14, 0.14);
          ud.leftArm.elbow.rotation.order = 'XYZ';
          ud.leftArm.elbow.rotation.set(-0.28, 0, 0);
          if (ud.leftArm.fingers) ud.leftArm.fingers.rotation.set(0, 0, -0.25);
        } else {
          const srcL = reloading && wUd.reloadGripLeft ? wUd.reloadGripLeft : wUd.gripLeft;
          s.tgtL.copy(srcL).applyQuaternion(s.qMount).add(ud.weaponMount.position);
          ModelFactory.poseArmIK(ud.leftArm.shoulder, ud.leftArm.elbow, upperLen, foreLen, s.tgtL, s.poleL, reloading ? 0.55 : 1.98);
          if (ud.leftArm.fingers) ud.leftArm.fingers.rotation.set(0, 0, reloading ? -0.65 : -1.02);
        }
      }

      createCharacterRig(characterId, weaponId, teamColor = null) {
        const cCfg = GAME_CONFIG.CHARACTERS.find(c => c.id === characterId) || GAME_CONFIG.CHARACTERS[0];
        if (cCfg.modelKey && this.externalTemplates[cCfg.modelKey] && typeof THREE.SkeletonUtils !== 'undefined') {
          return this.createExternalGLBRig(cCfg, weaponId);
        }

        // Minimal articulated silhouette placeholder while external GLB bundle finishes parsing
        const accentHex = teamColor !== null ? teamColor : cCfg.accent;
        const bodyMat = new THREE.MeshStandardMaterial({ color: cCfg.primary || 0x262d38, roughness: 0.65, metalness: 0.25 });
        const trimMat = new THREE.MeshStandardMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: 0.25, roughness: 0.4 });
        const root = new THREE.Group();
        const hips = new THREE.Group(); hips.position.set(0, 0.94, 0); root.add(hips);
        const torso = new THREE.Group(); torso.position.set(0, 0.08, 0); hips.add(torso);
        const torsoMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.48, 12), bodyMat); torsoMesh.position.y = 0.22; torso.add(torsoMesh);
        const head = new THREE.Group(); head.position.set(0, 0.52, 0); torso.add(head);
        const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), trimMat); headMesh.position.y = 0.11; head.add(headMesh);
        const makeArm = (sx) => {
          const shoulder = new THREE.Group(); shoulder.position.set(sx * 0.175, 0.38, 0); torso.add(shoulder);
          const u = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.26, 10), bodyMat); u.position.y = -0.13; shoulder.add(u);
          const elbow = new THREE.Group(); elbow.position.set(0, -0.27, 0); shoulder.add(elbow);
          const f = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.034, 0.25, 10), bodyMat); f.position.y = -0.125; elbow.add(f);
          return { shoulder, elbow };
        };
        const makeLeg = (sx) => {
          const hipJoint = new THREE.Group(); hipJoint.position.set(sx * 0.105, -0.02, 0); hips.add(hipJoint);
          const t = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.062, 0.44, 10), bodyMat); t.position.y = -0.22; hipJoint.add(t);
          const knee = new THREE.Group(); knee.position.set(0, -0.45, 0); hipJoint.add(knee);
          const s = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.045, 0.42, 10), bodyMat); s.position.y = -0.21; knee.add(s);
          const ankle = new THREE.Group(); ankle.position.set(0, -0.42, 0); knee.add(ankle);
          return { hipJoint, knee, ankle };
        };
        const rightArm = makeArm(-1), leftArm = makeArm(1), rightLeg = makeLeg(-1), leftLeg = makeLeg(1);
        const weaponMount = new THREE.Group(); weaponMount.rotation.order = 'YXZ'; weaponMount.position.set(-0.034, 0.190, 0.23); weaponMount.rotation.set(0.32, 0.92, 0.14); torso.add(weaponMount);
        const weaponMesh = this.createWeaponModel(weaponId); weaponMount.add(weaponMesh);
        const ud = { hips, torso, head, rightArm, leftArm, rightLeg, leftLeg, weaponMount, weaponMesh, upperLen: 0.27, foreLen: 0.26, characterId, weaponId };
        ModelFactory.solveRigArms(ud, false, false);
        root.userData = ud;
        return root;
      }

      createNameplate(name, isAlpha) {
          const canvas = document.createElement('canvas');
          canvas.width = 256;
          canvas.height = 64;
          const ctx = canvas.getContext('2d');
          const tex = new THREE.CanvasTexture(canvas);
          const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
          const sprite = new THREE.Sprite(mat);
          sprite.scale.set(1.60, 0.42, 1);
          sprite.position.set(0, 2.24, 0);

          let lastHp = -1;
          const draw = (hp) => {
            const roundedHp = Math.ceil(hp);
            if (roundedHp === lastHp) return;
            lastHp = roundedHp;
            ctx.clearRect(0, 0, 256, 64);
            ctx.fillStyle = 'rgba(6, 10, 20, 0.72)';
            ctx.fillRect(18, 6, 220, 48);
            ctx.strokeStyle = isAlpha ? '#00f0ff' : '#ff2a6d';
            ctx.lineWidth = 2;
            ctx.strokeRect(18, 6, 220, 48);
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 20px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(name.slice(0, 14), 128, 30);
            // HP bar
            ctx.fillStyle = 'rgba(255,255,255,0.2)';
            ctx.fillRect(34, 38, 188, 10);
            ctx.fillStyle = isAlpha ? '#00ff9d' : '#ff2a6d';
            ctx.fillRect(34, 38, Math.max(0, Math.min(1, hp / 100)) * 188, 10);
            tex.needsUpdate = true;
          };
          draw(100);
          sprite.userData = { draw };
          return sprite;
        }

        disposeHierarchy(root, sharedTextures = null) {
          if (!root) return;
          const cachedSet = sharedTextures ? new Set(Object.values(sharedTextures.cache || {})) : null;
          root.traverse((obj) => {
            if (obj.geometry && typeof obj.geometry.dispose === 'function' && !(obj.geometry.userData && obj.geometry.userData.sharedGLB)) {
              obj.geometry.dispose();
            }
            const mats = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
            mats.forEach((m) => {
              ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'].forEach((prop) => {
                const tex = m[prop];
                if (tex && (!cachedSet || !cachedSet.has(tex)) && !(tex.userData && tex.userData.sharedGLB)) {
                  tex.dispose();
                }
              });
              if (!(m.userData && m.userData.sharedGLB) && typeof m.dispose === 'function') m.dispose();
            });
          });
        }
      }

  ns.ModelFactory = ModelFactory;
})();
