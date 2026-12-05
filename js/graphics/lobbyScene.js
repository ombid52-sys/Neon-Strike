/* 3D Lobby Stage, Dual-Buffer Looping Backdrop & Squad Formation */
(() => {
  'use strict';
  const ns = (window.NeonStrike = window.NeonStrike || {});
  const { GAME_CONFIG, ModelFactory, escapeHtml } = ns;

  class LobbySceneManager {
      constructor(textures, modelFactory) {
        this.textures = textures;
        this.modelFactory = modelFactory;
        this.scene = new THREE.Scene();
        this.scene.background = null; // Transparent WebGL layer over 2.5D stage

        this.camera = new THREE.PerspectiveCamera(37, window.innerWidth / window.innerHeight, 0.1, 100);
        this.camera.position.set(0, 2.38, 4.35);
        this.camera.lookAt(0, 1.10, 0);

        this.characterGroup = new THREE.Group();
        this.characterGroup.position.set(0, 0, 0);
        this.scene.add(this.characterGroup);

        this.rosterMeshes = [];
        this.tagContainer = document.getElementById('lobby-nameplates');
        this.tmpTagVec = new THREE.Vector3();
        this.orbitYaw = 0;
        this.targetOrbitYaw = 0;

        this.hasVideo = false;
        this.videos = [];
        this.activeVideoIdx = 0;
        this.videoPrewarmed = false;
        this.pausedForMatch = false;
        this.rewindTimer = null;

        this.initBackdropStage();
        this.buildEnvironment();
      }

      initBackdropStage() {
        const vidA = document.getElementById('lobby-bg-video-a');
        const vidB = document.getElementById('lobby-bg-video-b');
        if (!vidA || !vidB) return;

        this.videos = [vidA, vidB];
        let errorCount = 0;

        vidA.addEventListener('loadeddata', () => {
          this.hasVideo = true;
          this.activeVideoIdx = 0;
          vidA.style.zIndex = '2';
          vidA.style.opacity = '1';
          vidA._op = '1';
          vidB.style.zIndex = '1';
          vidB.style.opacity = '0';
          vidB._op = '0';
          vidA.classList.add('ready');
          vidA.play().catch(() => { });
        }, { once: true });

        vidB.addEventListener('loadeddata', () => {
          if (this.activeVideoIdx !== 1) {
            vidB.pause();
            vidB.currentTime = 0;
            vidB.style.zIndex = '1';
            vidB.style.opacity = '0';
            vidB._op = '0';
          }
          vidB.classList.add('ready');
        }, { once: true });

        [vidA, vidB].forEach((vid, idx) => {
          vid.muted = true;
          vid.playsInline = true;
          vid.loop = false;
          vid.addEventListener('ended', () => {
            if (this.activeVideoIdx === idx && !this.pausedForMatch) {
              this.tickVideoHandoff();
            }
          });
          vid.addEventListener('error', () => {
            errorCount++;
            if (errorCount >= 2) this.hasVideo = false;
          }, { once: true });
        });

        // Unlock muted video playback on first pointer gesture if browser deferred autoplay
        const unlock = () => {
          const cur = this.videos[this.activeVideoIdx];
          if (this.hasVideo && !this.pausedForMatch && cur && cur.paused) {
            cur.play().catch(() => { });
          }
        };
        window.addEventListener('pointerdown', unlock, { once: true });

        vidA.src = 'assets/media/lobby-bg.mp4';
        vidB.src = 'assets/media/lobby-bg.mp4';
      }

      tickVideoHandoff() {
        if (!this.hasVideo || this.pausedForMatch || this.videos.length < 2) return;
        const cur = this.videos[this.activeVideoIdx];
        const next = this.videos[1 - this.activeVideoIdx];
        if (!cur || !next || !isFinite(cur.duration) || cur.duration <= 0.6) return;

        const remaining = cur.duration - cur.currentTime;
        const fadeSec = Math.min(0.85, Math.max(0.45, cur.duration * 0.16));
        const prewarmSec = fadeSec + 0.18;

        // Start standby buffer right before dissolve (standby is already rewound at t=0)
        if (!this.videoPrewarmed && !cur.ended && remaining <= prewarmSec && next.readyState >= 2) {
          this.videoPrewarmed = true;
          clearTimeout(this.rewindTimer);
          next.style.zIndex = '1';
          if (next._op !== '1') {
            next._op = '1';
            next.style.opacity = '1';
          }
          if (next.paused) next.play().catch(() => { });
        }

        // Smooth cosine cross-dissolve during final fadeSec
        if (this.videoPrewarmed && remaining <= fadeSec && remaining > 0.04 && (!next.paused || remaining <= 0.2)) {
          const t = Math.max(0, Math.min(1, remaining / fadeSec));
          const smoothAlpha = (0.5 - 0.5 * Math.cos(t * Math.PI)).toFixed(3);
          if (cur._op !== smoothAlpha) {
            cur._op = smoothAlpha;
            cur.style.opacity = smoothAlpha;
          }
        } else if (!this.videoPrewarmed && cur._op !== '1') {
          cur._op = '1';
          cur.style.opacity = '1';
        }

        // Seamless role flip at boundary and rewind hidden buffer cleanly for next cycle
        if ((cur.ended || remaining <= 0.045) && next.readyState >= 2) {
          if (next.paused) next.play().catch(() => { });
          next.style.zIndex = '2';
          next._op = '1';
          next.style.opacity = '1';
          cur.style.zIndex = '1';
          cur._op = '0';
          cur.style.opacity = '0';
          this.activeVideoIdx = 1 - this.activeVideoIdx;
          this.videoPrewarmed = false;

          clearTimeout(this.rewindTimer);
          this.rewindTimer = setTimeout(() => {
            if (this.videos[this.activeVideoIdx] === cur) return;
            cur.pause();
            if (cur.currentTime > 0.001) cur.currentTime = 0;
          }, 90);
        }
      }

      setVideoPaused(paused) {
        this.pausedForMatch = !!paused;
        clearTimeout(this.rewindTimer);
        this.videoPrewarmed = false;
        if (!this.hasVideo || this.videos.length < 2) return;
        const cur = this.videos[this.activeVideoIdx];
        const next = this.videos[1 - this.activeVideoIdx];
        if (this.pausedForMatch) {
          if (cur) cur.pause();
          if (next) next.pause();
        } else {
          if (next) {
            next.pause();
            if (next.currentTime > 0.001) next.currentTime = 0;
            next.style.zIndex = '1';
            next._op = '0';
            next.style.opacity = '0';
          }
          if (cur) {
            cur.style.zIndex = '2';
            cur._op = '1';
            cur.style.opacity = '1';
            cur.play().catch(() => { });
          }
        }
      }

      makeLobbyTexture(w, h, drawFn) {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        drawFn(c.getContext('2d'), w, h);
        return new THREE.CanvasTexture(c);
      }

      buildEnvironment() {
        // Video backdrop owns the horizon, cliffs, tower & glowing hexagonal deck: zero artificial 3D floor or fog
        this.scene.fog = null;

        // 1. Lighting calibrated strictly to lobby-bg.mp4: warm golden-hour left sun + cool sky bounce + cyan deck glow
        const hemi = new THREE.HemisphereLight(0xd4ebff, 0x3b5368, 0.90);
        this.scene.add(hemi);

        const keyLight = new THREE.DirectionalLight(0xffe4bd, 1.76);
        keyLight.position.set(-4.8, 6.2, 2.2);
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.set(1024, 1024);
        keyLight.shadow.camera.near = 1;
        keyLight.shadow.camera.far = 22;
        keyLight.shadow.camera.left = -3.8;
        keyLight.shadow.camera.right = 3.8;
        keyLight.shadow.camera.top = 3.4;
        keyLight.shadow.camera.bottom = -3.4;
        keyLight.shadow.bias = -0.0004;
        keyLight.shadow.normalBias = 0.02;
        this.scene.add(keyLight);

        const skyFill = new THREE.DirectionalLight(0xaad8ff, 0.48);
        skyFill.position.set(4.8, 3.8, 3.2);
        this.scene.add(skyFill);

        // Upward cyan deck reflection mimic from video balcony floor strips
        const deckCyanGlow = new THREE.PointLight(0x4be6ff, 0.56, 6.5);
        deckCyanGlow.position.set(0, 0.42, 0.88);
        this.scene.add(deckCyanGlow);

        // Crisp ambient occlusion contact shadow directly beneath operative boots for firm deck grounding
        this.contactShadowTex = this.makeLobbyTexture(128, 128, (ctx, w, h) => {
          const g = ctx.createRadialGradient(w * 0.5, h * 0.5, 4, w * 0.5, h * 0.5, w * 0.48);
          g.addColorStop(0.0, 'rgba(4, 10, 18, 0.72)');
          g.addColorStop(0.45, 'rgba(8, 16, 26, 0.34)');
          g.addColorStop(1.0, 'rgba(8, 16, 26, 0.0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
        });
        if (this.textures && this.textures.cache) {
          this.textures.cache['lobby_contact_ao'] = this.contactShadowTex;
        }

        // 2. Environment reflection map matching sunset cliff + waterfall + cyan tower for crisp PBR armor & weapon sheen
        const envTex = this.makeLobbyTexture(512, 256, (ctx, w, h) => {
          const sky = ctx.createLinearGradient(0, 0, 0, h);
          sky.addColorStop(0.0, '#3a7da8');
          sky.addColorStop(0.38, '#9ed4dc');
          sky.addColorStop(0.50, '#ffd4a6');
          sky.addColorStop(0.56, '#75b8c8');
          sky.addColorStop(1.0, '#1f4254');
          ctx.fillStyle = sky;
          ctx.fillRect(0, 0, w, h);

          const sunGlow = ctx.createRadialGradient(w * 0.28, h * 0.48, 8, w * 0.28, h * 0.48, 160);
          sunGlow.addColorStop(0.0, 'rgba(255, 244, 214, 0.80)');
          sunGlow.addColorStop(0.5, 'rgba(255, 198, 130, 0.30)');
          sunGlow.addColorStop(1.0, 'rgba(255, 198, 130, 0)');
          ctx.fillStyle = sunGlow;
          ctx.fillRect(0, 0, w, h);

          const cyanGlow = ctx.createRadialGradient(w * 0.65, h * 0.22, 6, w * 0.65, h * 0.22, 130);
          cyanGlow.addColorStop(0.0, 'rgba(110, 245, 255, 0.36)');
          cyanGlow.addColorStop(1.0, 'rgba(110, 245, 255, 0)');
          ctx.fillStyle = cyanGlow;
          ctx.fillRect(0, 0, w, h);
        });
        envTex.mapping = THREE.EquirectangularReflectionMapping;
        this.scene.environment = envTex;

        // 3. Invisible Shadow-Catcher plane aligned to the video hexagonal deck floor (y = 0)
        const shadowCatcher = new THREE.Mesh(
          new THREE.PlaneGeometry(14, 10),
          new THREE.ShadowMaterial({ color: 0x040b14, opacity: 0.48 })
        );
        shadowCatcher.rotation.x = -Math.PI / 2;
        shadowCatcher.position.set(0, 0, -0.35);
        shadowCatcher.receiveShadow = true;
        this.scene.add(shadowCatcher);
      }

      syncRoster(roster, localPeerId) {
        // Clear & dispose old rigs
        while (this.characterGroup.children.length > 0) {
          const child = this.characterGroup.children[0];
          this.characterGroup.remove(child);
          this.modelFactory.disposeHierarchy(child, this.textures);
        }
        this.rosterMeshes = [];
        if (this.tagContainer) this.tagContainer.innerHTML = '';

        // Place local player front-center, others in V-formation
        const sorted = [...roster].sort((a, b) => {
          if (a.peerId === localPeerId) return -1;
          if (b.peerId === localPeerId) return 1;
          return 0;
        });

        const slots = [
          { x: 0, y: 0.0, z: 0.14, rotY: 0.04, scale: 1.08 },
          { x: -0.95, y: 0.0, z: -0.50, rotY: 0.14, scale: 1.02 },
          { x: 0.95, y: 0.0, z: -0.50, rotY: -0.12, scale: 1.02 },
          { x: -1.78, y: 0.0, z: -1.02, rotY: 0.22, scale: 0.96 },
          { x: 1.78, y: 0.0, z: -1.02, rotY: -0.20, scale: 0.96 }
        ];

        sorted.slice(0, 5).forEach((p, idx) => {
          const rig = this.modelFactory.createCharacterRig(p.characterId, p.weaponId);
          const slot = slots[idx];
          rig.position.set(slot.x, slot.y, slot.z);
          rig.rotation.y = slot.rotY + (idx === 0 ? this.orbitYaw : 0);
          rig.scale.setScalar(slot.scale);

          // Confident tactical chest low-ready rifle hold fitted flush against character chest
          const ud = rig.userData;
          if (ud && ud.weaponMount) {
            const baseWz = (ud.chestFrontZ || 0.14) + 0.088;
            ud.weaponMount.rotation.order = 'YXZ';
            ud.weaponMount.position.set(-0.034, 0.190, baseWz);
            ud.weaponMount.rotation.set(0.32, 0.92, 0.14);
            ModelFactory.solveRigArms(ud, false, false);
          }

          // Soft ambient-occlusion contact shadow directly beneath the operative's boots
          if (this.contactShadowTex) {
            const ao = new THREE.Mesh(
              new THREE.PlaneGeometry(1.06, 0.82),
              new THREE.MeshBasicMaterial({ map: this.contactShadowTex, transparent: true, depthWrite: false })
            );
            ao.rotation.x = -Math.PI / 2;
            ao.position.set(0, 0.002, 0.03);
            rig.add(ao);
          }

          let tagEl = null;
          if (p.peerId !== localPeerId && this.tagContainer) {
            const roleClass = p.isHost ? 'is-host' : (p.isReady ? 'is-ready' : 'is-squad');
            const badgeText = p.isHost ? 'HOST' : (p.isReady ? 'RDY' : 'SQUAD');
            tagEl = document.createElement('div');
            tagEl.className = `lobby-nametag ${roleClass}`;
            tagEl.innerHTML = `<span class="lobby-nametag-name">${escapeHtml(String(p.username || 'Player').slice(0, 14))}</span><span class="lobby-nametag-badge">${badgeText}</span>`;
            this.tagContainer.appendChild(tagEl);
          }

          this.characterGroup.add(rig);
          this.rosterMeshes.push({ rig, phase: idx * 1.15, baseRotY: slot.rotY, tagEl, lastX: null, lastY: null });
        });

        this.updateNameplatePositions();
      }

      updateNameplatePositions() {
        if (!this.tagContainer || this.rosterMeshes.length === 0) return;
        this.characterGroup.updateMatrixWorld(true);
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        for (const entry of this.rosterMeshes) {
          if (!entry.tagEl) continue;
          this.tmpTagVec.set(0, 2.26, 0);
          entry.rig.localToWorld(this.tmpTagVec);
          this.tmpTagVec.project(this.camera);
          if (this.tmpTagVec.z > 1 || Math.abs(this.tmpTagVec.x) > 1.25) {
            if (entry.tagEl.style.display !== 'none') entry.tagEl.style.display = 'none';
            continue;
          }
          if (entry.tagEl.style.display === 'none') entry.tagEl.style.display = 'inline-flex';
          const sx = Math.round((this.tmpTagVec.x * 0.5 + 0.5) * vw);
          const sy = Math.round((-this.tmpTagVec.y * 0.5 + 0.5) * vh);
          if (entry.lastX !== sx || entry.lastY !== sy) {
            entry.tagEl.style.left = `${sx}px`;
            entry.tagEl.style.top = `${sy}px`;
            entry.lastX = sx;
            entry.lastY = sy;
          }
        }
      }

      update(dt, elapsed) {
        this.tickVideoHandoff();
        this.orbitYaw += (this.targetOrbitYaw - this.orbitYaw) * Math.min(1, dt * 8);
        // Spin only the local Lead Operative on the dais so squadmates stay grounded in side formation
        if (this.rosterMeshes[0]) {
          this.rosterMeshes[0].rig.rotation.y = this.rosterMeshes[0].baseRotY + this.orbitYaw;
        }

        // Commanding tactical chest low-ready idle stance: upright chest, flared right arm & shoulder-width legs
        for (let i = 0; i < this.rosterMeshes.length; i++) {
          const entry = this.rosterMeshes[i];
          const ud = entry.rig && entry.rig.userData;
          if (!ud) continue;
          const t = elapsed + entry.phase;
          const breath = Math.sin(t * 2.0);
          const scan = Math.sin(t * 0.65);

          ud.hips.position.y = 0.941 + breath * 0.004;
          ud.hips.rotation.set(0, -0.07, 0.01);
          ud.torso.rotation.set(
            0.018 + breath * 0.008,
            0.04 - scan * 0.020,
            0.008 - Math.cos(t * 0.55) * 0.005
          );
          ud.head.rotation.set(
            0.015 + Math.sin(t * 1.1) * 0.010,
            0.03 + scan * 0.020 + Math.sin(t * 0.75) * 0.028,
            0.010
          );

          const baseWz = (ud.chestFrontZ || 0.14) + 0.088;
          ud.weaponMount.rotation.order = 'YXZ';
          ud.weaponMount.position.set(-0.034, 0.190 + breath * 0.005, baseWz);
          ud.weaponMount.rotation.set(0.32 + breath * 0.012, 0.92 - scan * 0.015, 0.14);
          ModelFactory.solveRigArms(ud, false, false);

          // Grounded shoulder-width athletic tactical stance
          const lobbySplay = Math.max(-0.15, 0.055 - (ud.bindHipSplay || 0));
          ud.leftLeg.hipJoint.rotation.set(-0.055, 0.06, lobbySplay);
          ud.leftLeg.knee.rotation.x = 0.085;
          if (ud.leftLeg.ankle) ud.leftLeg.ankle.rotation.set(-0.030, 0, -lobbySplay);
          ud.rightLeg.hipJoint.rotation.set(0.045, -0.07, -lobbySplay);
          ud.rightLeg.knee.rotation.x = 0.070;
          if (ud.rightLeg.ankle) ud.rightLeg.ankle.rotation.set(-0.115, 0, lobbySplay);
        }

        this.updateNameplatePositions();
      }
    }

  ns.LobbySceneManager = LobbySceneManager;
})();
