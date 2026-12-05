/* 5v5 Team Deathmatch Simulation, Ballistics, Snapshots & Bot AI */
(() => {
  'use strict';
  const ns = (window.NeonStrike = window.NeonStrike || {});
  const { GAME_CONFIG, MapBuilder, ModelFactory, escapeHtml } = ns;

  class MatchManager {
    constructor(app) {
      this.app = app;
      this.scene = null;
      this.camera = null;
      this.map = null;
      this.entities = new Map(); // id -> entity
      this.guestInputs = new Map(); // peerId -> latest input
      this.tracers = [];
      this.particles = [];
      this.flashes = [];

      this.mode = 'cpc';
      this.modeCfg = GAME_CONFIG.GAME_MODES.cpc;
      this.cpcScoreTick = 0;

      this.scoreAlpha = 0;
      this.scoreBravo = 0;
      this.timeRemaining = this.modeCfg.duration;
      this.isFinished = false;
      this.isPaused = false;
      this.pointerLocked = false;

      this.snapshotAccum = 0;
      this.inputAccum = 0;

      // Local player input state
      this.keys = {};
      this.mouseDown = false;
      this.adsDown = false;
      this.yaw = Math.PI; // Facing North (-Z) from Alpha Spawn
      this.pitch = 0.08;
      this.recoilOffset = 0;
      this.camShake = 0;
      this.mobileMove = { x: 0, y: 0 };
      this.mobileSprint = false;
      this.mobileJump = false;

      this.tmpVec1 = new THREE.Vector3();
      this.tmpVec2 = new THREE.Vector3();
      this.tmpVec3 = new THREE.Vector3();
      this.tmpVec4 = new THREE.Vector3();
      this.tmpVec5 = new THREE.Vector3();

      this.pendingJump = false;
      this.lastMatesHtml = '';
      this.lastCpHtml = '';
      this.streakCount = 0;
      this.streakTimer = null;
      this.botDifficulty = 'tactical';
      this.minimapCanvas = null;
      this.minimapCtx = null;
      this.minimapBgCanvas = null;
      this.minimapAccum = 0;
      this.radarLosAccum = 0;
      this.hudMemo = {};
      this.crosshairEl = null;
      this.compassTrackEl = null;
      this.hudControlsCache = null;
      this.contactShadowTex = null;
      this.sharedFx = null;
      this.frameAimEnemy = false;
      this.crouchDown = false;
      this.camOffsetRight = 0.28;
      this.camEyeH = 1.36;
    }

    disposeScene() {
      for (let i = this.tracers.length - 1; i >= 0; i--) {
        const tr = this.tracers[i];
        if (this.scene) this.scene.remove(tr.line);
        tr.line.geometry.dispose();
        tr.line.material.dispose();
      }
      this.tracers = [];
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        if (this.scene) this.scene.remove(pt.mesh);
        if (!pt.shared) {
          pt.mesh.geometry.dispose();
          pt.mesh.material.dispose();
        }
      }
      this.particles = [];
      for (let i = this.flashes.length - 1; i >= 0; i--) {
        const fl = this.flashes[i];
        if (this.scene) this.scene.remove(fl.mesh);
        if (!fl.shared) {
          fl.mesh.geometry.dispose();
          fl.mesh.material.dispose();
        }
      }
      this.flashes = [];
      if (this.sharedFx) {
        this.sharedFx.flashGeo.dispose();
        this.sharedFx.flashMat.dispose();
        this.sharedFx.impactGeo.dispose();
        Object.values(this.sharedFx.impactMats).forEach(m => m.dispose());
        this.sharedFx = null;
      }
      if (this.contactShadowTex) {
        this.contactShadowTex.dispose();
        this.contactShadowTex = null;
      }
      if (this.scene) {
        if (this.scene.environment && typeof this.scene.environment.dispose === 'function') {
          this.scene.environment.dispose();
        }
        this.app.modelFactory.disposeHierarchy(this.scene, this.app.textures);
        this.scene = null;
      }
      this.entities.clear();
      this.guestInputs.clear();
    }

    initScene(mode = 'cpc') {
      this.disposeScene();
      this.mode = mode === 'tdm' ? 'tdm' : 'cpc';
      this.modeCfg = GAME_CONFIG.GAME_MODES[this.mode] || GAME_CONFIG.GAME_MODES.cpc;
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 320);
      this.map = new MapBuilder(this.app.textures, this.app.modelFactory);
      this.map.build(this.scene, this.mode);
      this.yaw = (this.map.spawnConfig && this.map.spawnConfig.alpha) ? this.map.spawnConfig.alpha.yaw : Math.PI;
      this.minimapCanvas = document.getElementById('hud-minimap');
      this.minimapCtx = this.minimapCanvas ? this.minimapCanvas.getContext('2d') : null;
      this.minimapBgCanvas = null;
      this.minimapAccum = 1;
      this.radarLosAccum = 1;
      this.hudMemo = {};
      this.crosshairEl = document.getElementById('crosshair');

      this.compassTrackEl = document.getElementById('hud-compass-track');
      if (this.compassTrackEl) {
        const labels = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
        let html = '';
        for (let d = -90; d <= 450; d += 15) {
          const norm = ((d % 360) + 360) % 360;
          const lbl = labels[norm] !== undefined ? labels[norm] : norm;
          const cls = labels[norm] !== undefined ? 'hud-compass-tick cardinal' : 'hud-compass-tick';
          html += `<span class="${cls}">${lbl}</span>`;
        }
        this.compassTrackEl.innerHTML = html;
      }

      this.hudControlsCache = {
        kills: document.getElementById('hud-my-kills'),
        hpFill: document.getElementById('hud-hp-fill'),
        capBar: document.getElementById('hud-capture-bar'),
        capLabel: document.getElementById('hud-capture-label'),
        capFill: document.getElementById('hud-capture-fill'),
        joyKnob: document.getElementById('m-joy-knob'),
        shoot: document.getElementById('m-btn-shoot'),
        shootLeft: document.getElementById('m-btn-shoot-left'),
        ads: document.getElementById('m-btn-ads'),
        sprint: document.getElementById('m-btn-sprint'),
        crouch: document.getElementById('m-btn-crouch'),
        jump: document.getElementById('m-btn-jump'),
        reload: document.getElementById('m-btn-reload'),
        pcMove: document.getElementById('pc-key-move'),
        pcSprint: document.getElementById('pc-key-sprint'),
        pcCrouch: document.getElementById('pc-key-crouch'),
        pcJump: document.getElementById('pc-key-jump'),
        pcFire: document.getElementById('pc-key-fire'),
        pcAds: document.getElementById('pc-key-ads'),
        pcReload: document.getElementById('pc-key-reload'),
        pcScore: document.getElementById('pc-key-score')
      };

      const aoC = document.createElement('canvas');
      aoC.width = 128;
      aoC.height = 128;
      const aoCtx = aoC.getContext('2d');
      const aoG = aoCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
      aoG.addColorStop(0.0, 'rgba(10, 14, 18, 0.68)');
      aoG.addColorStop(0.55, 'rgba(12, 18, 22, 0.34)');
      aoG.addColorStop(1.0, 'rgba(12, 18, 22, 0.0)');
      aoCtx.fillStyle = aoG;
      aoCtx.fillRect(0, 0, 128, 128);
      this.contactShadowTex = new THREE.CanvasTexture(aoC);

      this.sharedFx = {
        flashGeo: new THREE.SphereGeometry(0.14, 6, 6),
        flashMat: new THREE.MeshBasicMaterial({ color: 0xffc107, transparent: true, opacity: 0.9 }),
        impactGeo: new THREE.BoxGeometry(0.11, 0.11, 0.11),
        impactMats: {}
      };
    }

    getSpawnPoint(team, slotIndex) {
      const cfg = (this.map && this.map.spawnConfig && this.map.spawnConfig[team]) || { x: 0, y: 0, z: team === 'alpha' ? -8 : 31, axis: 'x' };
      const spread = [-4, -2, 0, 2, 4][slotIndex % 5];
      const depthJitter = (slotIndex % 2 === 0 ? 1 : -1) * 1.1;
      const sx = cfg.axis === 'z' ? (cfg.x + depthJitter) : (cfg.x + spread);
      const sz = cfg.axis === 'z' ? (cfg.z + spread) : (cfg.z + depthJitter);
      const sy = (this.map && typeof this.map.getGroundHeight === 'function')
        ? this.map.getGroundHeight(sx, sz, (typeof cfg.y === 'number' ? cfg.y : 2) + 2.0, GAME_CONFIG.PLAYER_RADIUS)
        : (cfg.y || 0);
      const spawnPos = new THREE.Vector3(sx, sy, sz);
      if (this.map && typeof this.map.resolveCollision === 'function') {
        this.map.resolveCollision(spawnPos, GAME_CONFIG.PLAYER_RADIUS, GAME_CONFIG.PLAYER_HEIGHT);
        spawnPos.y = this.map.getGroundHeight(spawnPos.x, spawnPos.z, spawnPos.y + 1.0, GAME_CONFIG.PLAYER_RADIUS);
      }
      return spawnPos;
    }

    startAsHost(lobbyRoster, mode = 'cpc') {
      this.resetState();
      this.mode = mode === 'tdm' ? 'tdm' : 'cpc';
      this.modeCfg = GAME_CONFIG.GAME_MODES[this.mode] || GAME_CONFIG.GAME_MODES.cpc;
      this.timeRemaining = this.modeCfg.duration;
      this.botDifficulty = this.app.storage.data.settings.botDifficulty || 'tactical';
      this.initScene(this.mode);

      const alphaYaw = this.map.spawnConfig.alpha.yaw;
      const bravoYaw = this.map.spawnConfig.bravo.yaw;
      const entityDefs = [];
      const chars = GAME_CONFIG.CHARACTERS;
      const weapons = GAME_CONFIG.WEAPONS;

      // Fixed 5v5 Rule: Team Alpha gets all human squadmates + AI bots filling vacant slots to 5
      const humans = lobbyRoster.slice(0, GAME_CONFIG.MAX_HUMANS);
      humans.forEach((h, i) => {
        const sp = this.getSpawnPoint('alpha', i);
        entityDefs.push({
          id: h.peerId,
          username: h.username,
          team: 'alpha',
          isBot: false,
          characterId: h.characterId,
          weaponId: h.weaponId,
          x: sp.x, y: sp.y, z: sp.z,
          yaw: alphaYaw,
          slot: i
        });
      });

      let botIdx = 0;
      for (let i = humans.length; i < GAME_CONFIG.TEAM_SIZE; i++) {
        const sp = this.getSpawnPoint('alpha', i);
        entityDefs.push({
          id: 'bot_a_' + i,
          username: GAME_CONFIG.BOT_NAMES_ALPHA[botIdx++ % 5],
          team: 'alpha',
          isBot: true,
          characterId: chars[i % chars.length].id,
          weaponId: weapons[i % weapons.length].id,
          x: sp.x, y: sp.y, z: sp.z,
          yaw: alphaYaw,
          slot: i
        });
      }

      // Fixed 5v5 Rule: Team Bravo always fields 5 AI opponents
      for (let i = 0; i < GAME_CONFIG.TEAM_SIZE; i++) {
        const sp = this.getSpawnPoint('bravo', i);
        entityDefs.push({
          id: 'bot_b_' + i,
          username: GAME_CONFIG.BOT_NAMES_BRAVO[i % 5],
          team: 'bravo',
          isBot: true,
          characterId: chars[(i + 2) % chars.length].id,
          weaponId: weapons[(i + 1) % weapons.length].id,
          x: sp.x, y: sp.y, z: sp.z,
          yaw: bravoYaw,
          slot: i
        });
      }

      entityDefs.forEach(def => this.spawnEntity(def));

      // Broadcast START_MATCH + selected mode to all guests
      this.app.net.broadcast({
        type: 'START_MATCH',
        mode: this.mode,
        duration: this.modeCfg.duration,
        entities: entityDefs
      });

      this.enterCombatUI();
    }

    startAsClient(entityDefs, duration, mode = 'cpc') {
      this.resetState();
      this.mode = mode === 'tdm' ? 'tdm' : 'cpc';
      this.modeCfg = GAME_CONFIG.GAME_MODES[this.mode] || GAME_CONFIG.GAME_MODES.cpc;
      this.timeRemaining = duration || this.modeCfg.duration;
      this.initScene(this.mode);
      entityDefs.forEach(def => this.spawnEntity(def));
      this.enterCombatUI();
    }

    resetState() {
      this.entities.clear();
      this.guestInputs.clear();
      this.tracers = [];
      this.particles = [];
      this.flashes = [];
      this.mode = 'cpc';
      this.modeCfg = GAME_CONFIG.GAME_MODES.cpc;
      this.cpcScoreTick = 0;

      this.scoreAlpha = 0;
      this.scoreBravo = 0;
      this.timeRemaining = this.modeCfg.duration;
      this.isFinished = false;
      this.isPaused = false;
      this.keys = {};
      this.mouseDown = false;
      this.adsDown = false;
      this.crouchDown = false;
      this.camEyeH = 1.36;
      this.yaw = Math.PI;
      this.pitch = 0.08;
      this.recoilOffset = 0;
      this.camShake = 0;
      this.pendingJump = false;
      this.mobileJump = false;
      this.mobileSprint = false;
      this.lastMatesHtml = '';
      this.lastCpHtml = '';
      this.streakCount = 0;
      this.snapshotAccum = 0;
      this.inputAccum = 0;
    }

    enterCombatUI() {
      document.getElementById('hud-killfeed').innerHTML = '';
      document.getElementById('hud-alpha-icons').innerHTML = '';
      document.getElementById('hud-bravo-icons').innerHTML = '';
      document.getElementById('damage-numbers').innerHTML = '';
      document.getElementById('hud-streak-banner').classList.remove('show');
      document.getElementById('hud-capture-bar').classList.add('hidden');
      document.getElementById('hud-live-scoreboard').classList.add('hidden');
      document.getElementById('respawn-overlay').classList.add('hidden');
      document.getElementById('match-result-overlay').classList.add('hidden');
      this.app.ui.showMatchHUD(true);
      this.syncHudSettings();
      if (!this.isTouchMode()) {
        this.setPaused(true);
      } else {
        this.setPaused(false);
      }
    }

    syncHudSettings() {
      const sett = this.app.storage.data.settings;
      const isTouch = this.isTouchMode();
      const mobCtrl = document.getElementById('mobile-controls');
      const pcCtrl = document.getElementById('pc-controls-bar');
      if (mobCtrl) mobCtrl.classList.toggle('hidden', !isTouch);
      if (pcCtrl) pcCtrl.classList.toggle('hidden', isTouch || sett.showKeyHints === false);
      const ch = this.crosshairEl || document.getElementById('crosshair');
      if (ch) ch.setAttribute('data-ch-color', sett.crosshairColor || 'gold');
      const fpsEl = document.getElementById('hud-fps-badge');
      if (fpsEl) fpsEl.classList.toggle('hidden', !sett.showFps);
      if (this.app.net.isHost) {
        this.botDifficulty = sett.botDifficulty || 'tactical';
      }
    }

    isTouchMode() {
      const layout = this.app.storage.data.settings.controlLayout;
      if (layout === 'touch') return true;
      if (layout === 'pc') return false;
      return ('ontouchstart' in window && navigator.maxTouchPoints > 0 && window.innerWidth < 1024);
    }

    spawnEntity(def) {
      const wCfg = GAME_CONFIG.WEAPONS.find(w => w.id === def.weaponId) || GAME_CONFIG.WEAPONS[0];
      const cCfg = GAME_CONFIG.CHARACTERS.find(c => c.id === def.characterId) || GAME_CONFIG.CHARACTERS[0];
      const teamAccent = def.team === 'alpha' ? 0x00f0ff : 0xff2a6d;
      const rig = this.app.modelFactory.createCharacterRig(def.characterId, def.weaponId, teamAccent);
      rig.scale.setScalar(0.86);
      rig.position.set(def.x, def.y, def.z);
      rig.rotation.y = def.yaw;
      this.scene.add(rig);

      let contactShadow = null;
      if (this.contactShadowTex) {
        contactShadow = new THREE.Mesh(
          new THREE.PlaneGeometry(1.18, 0.90),
          new THREE.MeshBasicMaterial({
            map: this.contactShadowTex,
            transparent: true,
            opacity: 0.72,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -1
          })
        );
        contactShadow.rotation.x = -Math.PI / 2;
        contactShadow.rotation.z = def.yaw;
        contactShadow.position.set(def.x, def.y + 0.025, def.z);
        this.scene.add(contactShadow);
      }

      const localId = this.app.net.peerId || 'local';
      let nameplate = null;
      if (def.id !== localId) {
        nameplate = this.app.modelFactory.createNameplate(def.username, def.team === 'alpha');
        rig.add(nameplate);
      }

      const startWp = this.map ? this.map.getNearestWaypointIndex(def) : 0;
      const entity = {
        id: def.id,
        username: def.username,
        team: def.team,
        isBot: !!def.isBot,
        characterId: def.characterId,
        weaponId: def.weaponId,
        weapon: wCfg,
        buildScale: cCfg.buildScale || 1.0,
        slot: def.slot || 0,
        rig,
        contactShadow,
        nameplate,

        pos: new THREE.Vector3(def.x, def.y, def.z),
        targetPos: new THREE.Vector3(def.x, def.y, def.z),
        vel: new THREE.Vector3(),
        yaw: def.yaw,
        aimYaw: def.yaw,
        targetYaw: def.yaw,
        pitch: 0,
        onGround: true,

        hp: 100,
        alive: true,
        respawnTimer: 0,
        ammo: wCfg.magSize,
        reloading: false,
        reloadTimer: 0,
        fireCooldown: 0,
        flashTimer: 0,
        fireHoldTimer: 0,
        weaponRecoil: 0,
        isSprinting: false,
        isAds: false,
        isCrouching: false,
        radarPingTimer: 0,
        walkPhase: 0,
        movingSpeed: 0,
        kills: 0,
        deaths: 0,

        // Bot AI state
        ai: {
          wpIndex: startWp,
          goalWp: startWp,
          path: [],
          role: (def.slot || 0) % 3,
          avoidTimer: 0,
          avoidDir: 1,
          strafeDir: 0,
          strafeTimer: 1.6 + Math.random() * 1.4,
          lastCheckPos: new THREE.Vector3(def.x, def.y, def.z),
          stuckTimer: 0,
          thinkTimer: Math.random() * 0.4,
          reactTimer: 0.25,
          burstTimer: 0.5,
          burstPause: 0,
          wantsSprint: Math.random() < 0.55,
          sprintDecisionTimer: 2.0 + Math.random() * 2.0,
          targetId: null
        }
      };

      this.entities.set(def.id, entity);
    }

    handlePlayerDisconnect(peerId) {
      const ent = this.entities.get(peerId);
      if (!ent || ent.isBot) return;
      // Convert disconnected/exited guest into a friendly AI bot so 5v5 stays balanced!
      ent.isBot = true;
      ent.username = ent.username + ' (AI)';
      this.guestInputs.delete(peerId);
    }

    setPaused(paused) {
      this.isPaused = paused;
      const overlay = document.getElementById('pointer-lock-overlay');
      overlay.classList.toggle('hidden', !paused || this.isFinished);
      if (paused) {
        this.mouseDown = false;
        this.adsDown = false;
        this.keys = {};
        if (this.app.ui) this.app.ui.updateAudioIcon();
        document.getElementById('hud-live-scoreboard').classList.add('hidden');
        if (document.pointerLockElement) {
          try { document.exitPointerLock(); } catch (e) { }
        }
      }
    }

    requestLock() {
      this.syncHudSettings();
      this.setPaused(false);
      const canvas = this.app.renderer.domElement;
      if (canvas && canvas.requestPointerLock && !this.isTouchMode()) {
        try { canvas.requestPointerLock(); } catch (e) { }
      }
    }

    receiveGuestInput(peerId, input) {
      if (!input) return;
      const prev = this.guestInputs.get(peerId);
      // Preserve pending jump if a jump packet arrived before simulation consumed it
      if (prev && prev.jump && !input.jump) input.jump = true;
      this.guestInputs.set(peerId, input);
    }

    triggerReloadById(entityId) {
      const ent = this.entities.get(entityId);
      if (!ent || !ent.alive || ent.reloading) return;
      if (ent.ammo >= ent.weapon.magSize) return;
      ent.reloading = true;
      ent.reloadTimer = ent.weapon.reloadTime;
      const localId = this.app.net.peerId || 'local';
      if (entityId === localId) {
        this.app.audio.playReload();
      }
    }

    getCameraPivot(pos, yaw, outVec, rightDist = 0.28, isCrouching = false) {
      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);
      const eyeH = (typeof isCrouching === 'number') ? isCrouching : (isCrouching ? 0.94 : 1.36);
      const head = this.tmpVec4.set(pos.x, pos.y + eyeH, pos.z);
      const dirX = -cosY;
      const dirZ = sinY;
      const shoulderDir = this.tmpVec5.set(dirX, 0, dirZ);
      const safeRight = Math.max(0.05, Math.min(rightDist, this.map.raycastWorldDistance(head, shoulderDir, rightDist + 0.18) - 0.16));
      return outVec.set(
        pos.x + dirX * safeRight,
        pos.y + eyeH,
        pos.z + dirZ * safeRight
      );
    }

    raycastEnemyHit(origin, dir, shooter, maxDist, minT = 0.05) {
      let hitEnt = null;
      let hitDist = maxDist;
      this.entities.forEach((target) => {
        if (!target.alive || target.team === shooter.team || target.id === shooter.id) return;
        const halfW = 0.36 * (target.buildScale || 1.0);
        const topH = target.isCrouching ? 1.08 : 1.56;
        const tHit = this.map.intersectAABB(origin, dir, {
          minX: target.pos.x - halfW, maxX: target.pos.x + halfW,
          minY: target.pos.y, maxY: target.pos.y + topH,
          minZ: target.pos.z - halfW, maxZ: target.pos.z + halfW
        });
        if (tHit !== null && tHit > minT && tHit < hitDist) {
          hitDist = tHit;
          hitEnt = target;
        }
      });
      return { hitEnt, hitDist };
    }

    findAimHit(shooter, pitch, maxRange, rightOffset = null, yawOverride = null) {
      const useYaw = yawOverride !== null ? yawOverride : (shooter.aimYaw !== undefined ? shooter.aimYaw : shooter.yaw);
      const sinY = Math.sin(useYaw);
      const cosY = Math.cos(useYaw);
      const cosP = Math.cos(pitch);
      const pivot = this.getCameraPivot(shooter.pos, useYaw, this.tmpVec1, rightOffset !== null ? rightOffset : this.camOffsetRight, !!shooter.isCrouching);
      const camDir = this.tmpVec2.set(sinY * cosP, Math.sin(pitch), cosY * cosP).normalize();
      const worldDist = this.map.raycastWorldDistance(pivot, camDir, maxRange);
      const enemyHit = this.raycastEnemyHit(pivot, camDir, shooter, worldDist, 0.25);
      return { pivot, camDir, aimDist: enemyHit.hitDist, hasEnemyHit: !!enemyHit.hitEnt };
    }

    getLocalInput(consumeJump = true) {
      let forward = 0, right = 0;
      if (this.keys['KeyW'] || this.keys['ArrowUp']) forward += 1;
      if (this.keys['KeyS'] || this.keys['ArrowDown']) forward -= 1;
      if (this.keys['KeyD'] || this.keys['ArrowRight']) right += 1;
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) right -= 1;

      if (Math.abs(this.mobileMove.x) > 0.08 || Math.abs(this.mobileMove.y) > 0.08) {
        right = this.mobileMove.x;
        forward = -this.mobileMove.y;
      }

      const jump = !!(this.keys['Space'] || this.mobileJump || this.pendingJump);
      if (consumeJump) {
        this.mobileJump = false;
        this.pendingJump = false;
      }

      const hasMove = Math.hypot(forward, right) > 0.1;
      const sprintHeld = !!(this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.mobileSprint);
      const adsActive = this.adsDown && !this.isPaused;
      const isSprintActive = sprintHeld && hasMove && !adsActive;
      if (isSprintActive || jump) {
        this.crouchDown = false;
      }

      const effectivePitch = Math.max(-0.85, Math.min(0.65, this.pitch + this.recoilOffset));
      let aimHasEnemy = false;
      if (!this.isPaused) {
        const localEnt = this.entities.get(this.app.net.peerId || 'local');
        if (localEnt && localEnt.alive) {
          aimHasEnemy = this.findAimHit(localEnt, effectivePitch, localEnt.weapon.range, this.camOffsetRight, this.yaw).hasEnemyHit;
        }
      }
      this.frameAimEnemy = aimHasEnemy;

      let autoFire = false;
      const allowAutoFire = this.app.storage.data.settings.autoFire !== false;
      if (allowAutoFire && aimHasEnemy && !this.isPaused && !this.mouseDown && !isSprintActive) {
        const localEnt = this.entities.get(this.app.net.peerId || 'local');
        if (localEnt && localEnt.alive && !localEnt.reloading && localEnt.ammo > 0) {
          autoFire = true;
        }
      }

      return {
        forward,
        right,
        sprint: sprintHeld,
        jump,
        crouch: !!(this.crouchDown && !isSprintActive && !this.isPaused),
        fire: (this.mouseDown || autoFire) && !isSprintActive && !this.isPaused,
        ads: adsActive,
        freeCam: true,
        yaw: this.yaw,
        pitch: effectivePitch
      };
    }

    update(dt) {
      if (this.isFinished) return;

      const localId = this.app.net.peerId || 'local';
      const localEnt = this.entities.get(localId);

      if (this.app.net.isHost) {
        const localInput = this.isPaused
          ? { forward: 0, right: 0, sprint: false, jump: false, fire: false, ads: false, freeCam: true, yaw: this.yaw, pitch: this.pitch }
          : this.getLocalInput(true);

        // Authoritative match clock
        this.timeRemaining = Math.max(0, this.timeRemaining - dt);
        if (this.timeRemaining <= 0) {
          this.concludeMatch();
          return;
        }

        // Simulate every entity
        this.entities.forEach((ent) => {
          if (ent.radarPingTimer > 0) ent.radarPingTimer = Math.max(0, ent.radarPingTimer - dt);
          if (!ent.alive) {
            ent.respawnTimer -= dt;
            if (ent.respawnTimer <= 0) {
              this.respawnEntity(ent);
            }
            return;
          }

          // Reload & cooldowns
          if (ent.fireCooldown > 0) ent.fireCooldown -= dt;
          if (ent.reloading) {
            ent.reloadTimer -= dt;
            if (ent.reloadTimer <= 0) {
              ent.reloading = false;
              ent.ammo = ent.weapon.magSize;
              if (ent.id === localId) this.app.audio.playReloadComplete();
            }
          }

          if (ent.id === localId) {
            this.simulateCharacter(ent, localInput, dt);
          } else if (!ent.isBot) {
            const gInp = this.guestInputs.get(ent.id) || { forward: 0, right: 0, sprint: false, jump: false, fire: false, ads: false, yaw: ent.yaw, pitch: ent.pitch };
            this.simulateCharacter(ent, gInp, dt);
            gInp.jump = false;
          } else {
            this.simulateBot(ent, dt);
          }
        });

        this.resolveEntitySeparation();

        // Control Point Clash Capture & Dominance Scoring
        if (this.mode === 'cpc') {
          this.updateControlPoints(dt);
          if (this.isFinished) return;
        }

        // Barrel respawn timers
        if (this.map && this.map.barrels) {
          for (let i = 0; i < this.map.barrels.length; i++) {
            const b = this.map.barrels[i];
            if (!b.alive) {
              b.respawnTimer -= dt;
              if (b.respawnTimer <= 0) {
                b.alive = true;
                b.hp = 35;
                b.mesh.visible = true;
                this.app.net.broadcast({ type: 'BARREL_RESPAWN', id: b.id });
              }
            }
          }
        }

        // Broadcast authoritative snapshot at 20Hz
        this.snapshotAccum += dt;
        if (this.snapshotAccum >= 1 / GAME_CONFIG.SNAPSHOT_HZ) {
          this.snapshotAccum = 0;
          this.broadcastSnapshot();
        }
      } else {
        // Guest: send inputs at 30Hz (consume buffered jump only when sent)
        this.inputAccum += dt;
        const shouldSend = this.inputAccum >= 1 / GAME_CONFIG.INPUT_HZ;
        const localInput = this.isPaused
          ? { forward: 0, right: 0, sprint: false, jump: false, fire: false, ads: false, freeCam: true, yaw: this.yaw, pitch: this.pitch }
          : this.getLocalInput(shouldSend);

        if (shouldSend) {
          this.inputAccum = 0;
          this.app.net.sendToHost({ type: 'PLAYER_INPUT', input: localInput });
        }

        // Smooth local client prediction + remote interpolation
        this.entities.forEach((ent) => {
          if (ent.radarPingTimer > 0) ent.radarPingTimer = Math.max(0, ent.radarPingTimer - dt);
          if (ent.id === localId && ent.alive) {
            this.simulateCharacter(ent, localInput, dt, true);
            // Threshold-based reconciliation so moving guests don't rubberband backward
            const errXZ = Math.hypot(ent.pos.x - ent.targetPos.x, ent.pos.z - ent.targetPos.z);
            if (errXZ > 3.2) {
              ent.pos.copy(ent.targetPos);
            } else if (errXZ > 0.32) {
              const alpha = Math.min(1, dt * 6);
              ent.pos.x += (ent.targetPos.x - ent.pos.x) * alpha;
              ent.pos.z += (ent.targetPos.z - ent.pos.z) * alpha;
            }
            if (Math.abs(ent.pos.y - ent.targetPos.y) > 0.85) {
              ent.pos.y += (ent.targetPos.y - ent.pos.y) * Math.min(1, dt * 8);
            }
          } else {
            ent.pos.lerp(ent.targetPos, Math.min(1, dt * 12));
            let diff = ent.targetYaw - ent.yaw;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            ent.yaw += diff * Math.min(1, dt * 12);
          }
        });
      }

      // Update 3D Control Point beams, visual rigs, tracers, particles, camera & HUD
      this.updateControlPointVisuals();
      this.updateVisuals(dt, localEnt);
      this.updateCamera(dt, localEnt);
      this.updateHUD(localEnt, dt);
    }

    updateControlPoints(dt) {
      if (!this.map || !this.map.controlPoints || this.isFinished) return;
      const cps = this.map.controlPoints;
      let alphaOwned = 0, bravoOwned = 0;

      for (let i = 0; i < cps.length; i++) {
        const cp = cps[i];
        let aCnt = 0, bCnt = 0;
        this.entities.forEach((e) => {
          if (!e.alive || Math.abs(e.pos.y - cp.y) > 3.2) return;
          const dSq = (e.pos.x - cp.x) * (e.pos.x - cp.x) + (e.pos.z - cp.z) * (e.pos.z - cp.z);
          if (dSq <= cp.radius * cp.radius) {
            if (e.team === 'alpha') aCnt++;
            else bCnt++;
          }
        });

        if (aCnt > 0 && bCnt > 0) {
          cp.contested = true;
        } else if (aCnt > 0) {
          cp.contested = false;
          const rate = 22 + (aCnt - 1) * 9;
          cp.progress = Math.min(100, cp.progress + rate * dt);
          if (cp.progress >= 100) cp.owner = 'alpha';
          else if (cp.owner === 'bravo' && cp.progress > 0) cp.owner = 'neutral';
        } else if (bCnt > 0) {
          cp.contested = false;
          const rate = 22 + (bCnt - 1) * 9;
          cp.progress = Math.max(-100, cp.progress - rate * dt);
          if (cp.progress <= -100) cp.owner = 'bravo';
          else if (cp.owner === 'alpha' && cp.progress < 0) cp.owner = 'neutral';
        } else {
          cp.contested = false;
        }

        if (cp.owner === 'alpha') alphaOwned++;
        else if (cp.owner === 'bravo') bravoOwned++;
      }

      this.cpcScoreTick += dt;
      if (this.cpcScoreTick >= 1.0) {
        this.cpcScoreTick -= 1.0;
        this.scoreAlpha = Math.min(this.modeCfg.scoreLimit, this.scoreAlpha + alphaOwned);
        this.scoreBravo = Math.min(this.modeCfg.scoreLimit, this.scoreBravo + bravoOwned);
        if (this.scoreAlpha >= this.modeCfg.scoreLimit || this.scoreBravo >= this.modeCfg.scoreLimit) {
          this.concludeMatch();
        }
      }
    }

    updateControlPointVisuals() {
      if (!this.map || !this.map.controlPoints) return;
      const pulse = 0.22 + 0.10 * Math.sin(performance.now() * 0.008);
      for (let i = 0; i < this.map.controlPoints.length; i++) {
        const cp = this.map.controlPoints[i];
        const col = cp.contested
          ? 0xfacc15
          : (cp.owner === 'alpha' ? 0x38bdf8 : (cp.owner === 'bravo' ? 0xff3b5c : 0xf1f5f9));
        cp.ringMat.color.setHex(col);
        cp.zoneMat.color.setHex(col);
        cp.beamMat.color.setHex(col);
        cp.beamMat.opacity = cp.contested ? pulse + 0.14 : (cp.owner === 'neutral' ? 0.20 : 0.34);
      }
    }

    resolveEntitySeparation() {
      const list = [];
      this.entities.forEach(e => { if (e.alive) list.push(e); });
      const minDist = 1.02;
      const minDistSq = minDist * minDist;
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i], b = list[j];
          if (Math.abs(a.pos.y - b.pos.y) > 1.8) continue;
          const dx = b.pos.x - a.pos.x;
          const dz = b.pos.z - a.pos.z;
          const dSq = dx * dx + dz * dz;
          if (dSq > 1e-5 && dSq < minDistSq) {
            const d = Math.sqrt(dSq);
            const push = (minDist - d) * 0.5;
            const nx = (dx / d) * push;
            const nz = (dz / d) * push;
            a.pos.x -= nx; a.pos.z -= nz;
            b.pos.x += nx; b.pos.z += nz;
          }
        }
      }
      for (let i = 0; i < list.length; i++) {
        this.map.resolveCollision(list[i].pos, GAME_CONFIG.PLAYER_RADIUS, GAME_CONFIG.PLAYER_HEIGHT);
      }
    }

    simulateCharacter(ent, inp, dt, predictionOnly = false) {
      const camYaw = inp.yaw;
      ent.aimYaw = camYaw;
      ent.pitch = Math.max(-0.85, Math.min(0.65, inp.pitch));

      // Compute camera-relative desired movement vector (preserving fractional bot/joystick speeds)
      const sinC = Math.sin(camYaw);
      const cosC = Math.cos(camYaw);
      const moveMag = Math.min(1, Math.hypot(inp.forward, inp.right));
      let moveX = sinC * inp.forward - cosC * inp.right;
      let moveZ = cosC * inp.forward + sinC * inp.right;
      const len = Math.hypot(moveX, moveZ);
      const hasMove = len > 0.05;
      if (len > 1e-4) {
        moveX /= len;
        moveZ /= len;
      }

      const canSprint = !!(inp.sprint && (inp.freeCam ? hasMove : inp.forward > 0.2) && !inp.ads);
      const wantsAim = !!((inp.fire && !canSprint) || inp.ads);

      if (!inp.freeCam) {
        ent.yaw = camYaw;
      } else if (wantsAim) {
        // Immediate tactical snap toward camera aim direction whenever firing or ADS
        let diff = camYaw - ent.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        ent.yaw += diff * Math.min(1, dt * 42);
      } else if (hasMove) {
        // Responsive Free-3D turn in direction of travel
        const moveYaw = Math.atan2(moveX, moveZ);
        let diff = moveYaw - ent.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        ent.yaw += diff * Math.min(1, dt * 18);
      }

      // Apply weapon mobility multiplier + bot skill pace + responsive ground inertia
      const mobScale = 0.86 + ((ent.weapon.stats ? ent.weapon.stats.mob : 70) / 100) * 0.22;
      const paceScale = inp.speedScale || 1.0;
      const isCrouching = !!(inp.crouch && !canSprint && ent.onGround);
      let speed = GAME_CONFIG.WALK_SPEED * mobScale * paceScale;
      if (isCrouching) speed = GAME_CONFIG.ADS_SPEED * 0.82 * mobScale * paceScale;
      else if (inp.ads) speed = GAME_CONFIG.ADS_SPEED * mobScale * paceScale;
      else if (canSprint) speed = GAME_CONFIG.SPRINT_SPEED * mobScale * paceScale;

      const targetVx = hasMove ? moveX * speed * moveMag : 0;
      const targetVz = hasMove ? moveZ * speed * moveMag : 0;
      const accel = ent.onGround ? Math.min(1, dt * 28) : Math.min(1, dt * 10);
      ent.vel.x += (targetVx - ent.vel.x) * accel;
      ent.vel.z += (targetVz - ent.vel.z) * accel;

      const prevX = ent.pos.x;
      const prevZ = ent.pos.z;
      ent.pos.x += ent.vel.x * dt;
      ent.pos.z += ent.vel.z * dt;
      ent.movingSpeed = Math.hypot(ent.vel.x, ent.vel.z);

      const bodySin = Math.sin(ent.yaw);
      const bodyCos = Math.cos(ent.yaw);
      ent.localFwd = (ent.vel.x * bodySin + ent.vel.z * bodyCos) / Math.max(0.1, GAME_CONFIG.SPRINT_SPEED);
      ent.localRight = (-ent.vel.x * bodyCos + ent.vel.z * bodySin) / Math.max(0.1, GAME_CONFIG.WALK_SPEED);
      ent.isSprinting = canSprint;
      ent.isAds = !!inp.ads;
      ent.isCrouching = isCrouching;

      // Jump & Gravity with platform/crate support
      if (inp.jump && ent.onGround) {
        ent.vel.y = GAME_CONFIG.JUMP_VEL;
        ent.onGround = false;
        ent.isCrouching = false;
      }
      ent.vel.y -= GAME_CONFIG.GRAVITY * dt;
      ent.pos.y += ent.vel.y * dt;

      const wasOnGround = !!ent.onGround;
      const preResolveY = ent.pos.y;
      this.map.resolveCollision(ent.pos, GAME_CONFIG.PLAYER_RADIUS, ent.isCrouching ? 1.08 : GAME_CONFIG.PLAYER_HEIGHT);
      if (typeof this.map.isOnPlayableWhiteArea === 'function' && !this.map.isOnPlayableWhiteArea(ent.pos.x, ent.pos.z, ent.pos.y)) {
        if (this.map.isOnPlayableWhiteArea(ent.pos.x, prevZ, ent.pos.y)) {
          ent.pos.z = prevZ;
          ent.vel.z = 0;
        } else if (this.map.isOnPlayableWhiteArea(prevX, ent.pos.z, ent.pos.y)) {
          ent.pos.x = prevX;
          ent.vel.x = 0;
        } else {
          ent.pos.x = prevX;
          ent.pos.z = prevZ;
          ent.vel.x = 0;
          ent.vel.z = 0;
        }
        this.map.resolveCollision(ent.pos, GAME_CONFIG.PLAYER_RADIUS, ent.isCrouching ? 1.08 : GAME_CONFIG.PLAYER_HEIGHT);
      }
      if (ent.pos.y < preResolveY - 0.001 && ent.vel.y > 0) {
        ent.vel.y = 0;
      }

      const groundY = this.map.getGroundHeight(ent.pos.x, ent.pos.z, ent.pos.y, GAME_CONFIG.PLAYER_RADIUS);
      const snapTol = (wasOnGround && ent.vel.y <= 0.1) ? 0.16 : 0;
      if (ent.pos.y <= groundY + snapTol) {
        ent.pos.y = groundY;
        ent.vel.y = 0;
        ent.onGround = true;
      } else {
        ent.onGround = false;
      }

      // Shooting & raise timer (host-authoritative; blocked while sprinting)
      if (inp.fire && !ent.isSprinting && !ent.reloading && ent.ammo > 0) {
        ent.fireHoldTimer = Math.max(ent.fireHoldTimer || 0, 0.22);
      }
      if (!predictionOnly && inp.fire && !ent.isSprinting && ent.fireCooldown <= 0 && !ent.reloading) {
        if (ent.ammo > 0) {
          this.fireWeapon(ent, inp.ads);
        } else {
          this.triggerReloadById(ent.id);
        }
      }
    }

    simulateBot(bot, dt) {
      const ai = bot.ai;
      ai.thinkTimer -= dt;
      ai.strafeTimer -= dt;
      ai.stuckTimer += dt;
      if (ai.reactTimer > 0) ai.reactTimer -= dt;
      ai.sprintDecisionTimer = (ai.sprintDecisionTimer || 0) - dt;

      // Balanced human-like pacing across Casual, Tactical, and Veteran bots
      const diffCfg = this.botDifficulty === 'casual'
        ? { turn: 2.8, think: 0.52, react: 0.50, range: 34, speedScale: 0.72, sprintProb: 0.30, strafeMag: 0.36, burstOn: 0.42, burstOff: 0.46 }
        : (this.botDifficulty === 'veteran'
          ? { turn: 6.2, think: 0.24, react: 0.18, range: 48, speedScale: 0.92, sprintProb: 0.72, strafeMag: 0.62, burstOn: 0.85, burstOff: 0.18 }
          : { turn: 4.2, think: 0.34, react: 0.32, range: 42, speedScale: 0.84, sprintProb: 0.52, strafeMag: 0.48, burstOn: 0.62, burstOff: 0.30 });

      // Reload if empty
      if (bot.ammo <= 0 && !bot.reloading) {
        this.triggerReloadById(bot.id);
      }

      const maxWp = Math.max(1, (this.map && this.map.waypoints ? this.map.waypoints.length : 1));
      const pickBotGoal = (curPos) => {
        const map = this.map;
        const wps = map && map.waypoints ? map.waypoints : [];
        if (!wps.length) return 0;

        // Specialized CPC role blend: Capture A/B/C vs Indoor/Upper Flanking
        if (this.mode === 'cpc' && map.controlPoints && map.controlPoints.length >= 3 && Math.random() < (ai.role === 1 ? 0.45 : 0.72)) {
          const priority = [];
          map.controlPoints.forEach((cp, idx) => {
            if (cp.owner !== bot.team || cp.contested) priority.push(idx);
          });
          const cpIdx = priority.length
            ? priority[Math.floor(Math.random() * priority.length)]
            : Math.floor(Math.random() * map.controlPoints.length);
          const cpPool = (map.cpWaypoints && map.cpWaypoints[cpIdx] && map.cpWaypoints[cpIdx].length)
            ? map.cpWaypoints[cpIdx] : null;
          if (cpPool) return cpPool[Math.floor(Math.random() * cpPool.length)];
        }

        // Choose across indoor rooms, upper terraces, and far map sectors so bots use the ENTIRE map
        const indoor = map.indoorWaypoints || [];
        const upper = map.upperWaypoints || [];
        let pool = null;
        if (ai.role === 1 && indoor.length && Math.random() < 0.58) pool = indoor;
        else if (ai.role === 2 && upper.length && Math.random() < 0.50) pool = upper;

        for (let attempt = 0; attempt < 8; attempt++) {
          const cand = pool
            ? pool[Math.floor(Math.random() * pool.length)]
            : Math.floor(Math.random() * maxWp);
          const wp = wps[cand];
          if (wp && wp.distanceTo(curPos) > 10.0) return cand;
        }
        return Math.floor(Math.random() * maxWp);
      };

      const ensurePath = () => {
        const curWp = this.map.getNearestWaypointIndex(bot.pos);
        if (!ai.path || !ai.path.length) {
          ai.goalWp = pickBotGoal(bot.pos);
          ai.path = this.map.findPath(curWp, ai.goalWp);
        }
      };
      ensurePath();

      // Progressive stuck recovery & obstacle whisker sidestepping
      if (ai.avoidTimer > 0) ai.avoidTimer -= dt;
      if (ai.stuckTimer > 0.75) {
        const moved = bot.pos.distanceTo(ai.lastCheckPos);
        if (moved < 0.38) {
          const curWp = this.map.getNearestWaypointIndex(bot.pos);
          if (moved < 0.14) {
            ai.goalWp = pickBotGoal(bot.pos);
          }
          ai.path = this.map.findPath(curWp, ai.goalWp);
          ai.avoidDir = (ai.avoidDir === 1) ? -1 : 1;
          ai.avoidTimer = 0.55;
        }
        ai.lastCheckPos.copy(bot.pos);
        ai.stuckTimer = 0;
      }

      // Scan for nearest visible enemy
      let bestEnemy = null;
      let bestDist = diffCfg.range;
      const eyeFrom = this.tmpVec1.set(bot.pos.x, bot.pos.y + 1.32, bot.pos.z);

      if (ai.thinkTimer <= 0) {
        const prevTarget = ai.targetId;
        ai.thinkTimer = diffCfg.think + Math.random() * 0.14;
        this.entities.forEach((other) => {
          if (!other.alive || other.team === bot.team) return;
          const d = bot.pos.distanceTo(other.pos);
          if (d < bestDist) {
            const eyeTo = this.tmpVec2.set(other.pos.x, other.pos.y + (other.isCrouching ? 0.88 : 1.24), other.pos.z);
            if (this.map.hasLineOfSight(eyeFrom, eyeTo)) {
              bestDist = d;
              bestEnemy = other;
            }
          }
        });
        ai.targetId = bestEnemy ? bestEnemy.id : null;
        if (ai.targetId && ai.targetId !== prevTarget) {
          ai.reactTimer = diffCfg.react + Math.random() * 0.12;
        }
      } else if (ai.targetId) {
        const cand = this.entities.get(ai.targetId);
        if (cand && cand.alive) {
          const d = bot.pos.distanceTo(cand.pos);
          const eyeTo = this.tmpVec2.set(cand.pos.x, cand.pos.y + (cand.isCrouching ? 0.88 : 1.24), cand.pos.z);
          if (d < diffCfg.range + 4 && this.map.hasLineOfSight(eyeFrom, eyeTo)) {
            bestEnemy = cand;
            bestDist = d;
          } else {
            ai.targetId = null;
          }
        } else {
          ai.targetId = null;
        }
      }

      const inp = { forward: 0, right: 0, sprint: false, jump: false, fire: false, ads: false, speedScale: diffCfg.speedScale, yaw: bot.yaw, pitch: 0 };

      if (bestEnemy) {
        const dx = bestEnemy.pos.x - bot.pos.x;
        const dz = bestEnemy.pos.z - bot.pos.z;
        const horizDist = Math.max(0.5, Math.hypot(dx, dz));
        const desiredYaw = Math.atan2(dx, dz);
        let diff = desiredYaw - bot.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        inp.yaw = bot.yaw + diff * Math.min(1, dt * diffCfg.turn);
        const tgtChest = bestEnemy.pos.y + (bestEnemy.isCrouching ? 0.78 : 1.12);
        inp.pitch = Math.atan2(tgtChest - (bot.pos.y + 1.28), horizDist);

        // Measured human-like combat rhythm: alternate steady aim-shoot pauses with natural strafes
        if (ai.strafeTimer <= 0) {
          const r = Math.random();
          ai.strafeDir = r < 0.34 ? 0 : (r < 0.67 ? 1 : -1);
          ai.strafeTimer = 1.6 + Math.random() * 1.8;
        }
        inp.right = ai.strafeDir * diffCfg.strafeMag;
        inp.ads = bestDist > 6.5;
        const idealRange = bot.weapon.modelType === 'shotgun' ? 8.5 : (bot.weapon.modelType === 'dmr' ? 24 : 17);
        if (bestDist > idealRange + 4) inp.forward = 0.65;
        else if (bestDist < idealRange - 4) inp.forward = -0.45;

        // Trigger burst discipline + human reaction delay
        if (ai.burstPause > 0) {
          ai.burstPause -= dt;
        } else {
          ai.burstTimer -= dt;
          if (ai.burstTimer <= 0) {
            ai.burstPause = diffCfg.burstOff + Math.random() * 0.16;
            ai.burstTimer = diffCfg.burstOn + Math.random() * 0.25;
          }
        }

        // Verify muzzle clearance & reaction readiness before firing
        if (ai.reactTimer <= 0 && ai.burstPause <= 0 && Math.abs(diff) < 0.24 && !bot.reloading) {
          const sinY = Math.sin(inp.yaw), cosY = Math.cos(inp.yaw);
          const muzzle = this.tmpVec2.set(
            bot.pos.x + sinY * 0.52 - cosY * 0.20,
            bot.pos.y + 1.28,
            bot.pos.z + cosY * 0.52 + sinY * 0.20
          );
          const dirToTarget = this.tmpVec3.set(
            bestEnemy.pos.x - muzzle.x,
            tgtChest - muzzle.y,
            bestEnemy.pos.z - muzzle.z
          ).normalize();
          const clearDist = this.map.raycastWorldDistance(muzzle, dirToTarget, Math.min(2.2, bestDist));
          if (clearDist >= Math.min(1.5, bestDist - 0.3)) {
            inp.fire = true;
          } else {
            // Step away from blocking cover
            ai.strafeDir = -1;
            inp.right = -0.55;
          }
        }
      } else {
        // Tactical reload while safe between fights
        if (bot.ammo < Math.ceil(bot.weapon.magSize * 0.35) && !bot.reloading) {
          this.triggerReloadById(bot.id);
        }

        if (ai.sprintDecisionTimer <= 0) {
          ai.wantsSprint = Math.random() < diffCfg.sprintProb;
          ai.sprintDecisionTimer = 2.2 + Math.random() * 2.4;
        }

        // Pop reached navmesh nodes (with short multi-step lookahead when aligned horizontally & vertically)
        while (ai.path.length > 0) {
          const node = this.map.waypoints[ai.path[0]];
          if (!node) { ai.path.shift(); continue; }
          const dXZ = Math.hypot(node.x - bot.pos.x, node.z - bot.pos.z);
          if (dXZ < 1.35 && Math.abs(node.y - bot.pos.y) < 1.35) {
            ai.wpIndex = ai.path.shift();
          } else {
            break;
          }
        }
        if (!ai.path.length) {
          ai.goalWp = pickBotGoal(bot.pos);
          ai.path = this.map.findPath(this.map.getNearestWaypointIndex(bot.pos), ai.goalWp);
        }

        const wp = this.map.waypoints[ai.path[0]] || this.map.waypoints[0];
        if (wp) {
          const dx = wp.x - bot.pos.x;
          const dz = wp.z - bot.pos.z;
          const desiredYaw = Math.atan2(dx, dz);
          let diff = desiredYaw - bot.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          inp.yaw = bot.yaw + diff * Math.min(1, dt * 6.5);
          inp.forward = ai.wantsSprint ? 0.92 : 0.84;
          inp.sprint = !!ai.wantsSprint && ai.avoidTimer <= 0;
          if (ai.avoidTimer > 0) {
            inp.right = ai.avoidDir * 0.65;
          }
        }
      }

      this.simulateCharacter(bot, inp, dt);
    }

    fireWeapon(shooter, isAds) {
      const w = shooter.weapon;
      shooter.ammo = Math.max(0, shooter.ammo - 1);
      shooter.fireCooldown = 1 / w.fireRate;
      shooter.flashTimer = 0.06;
      shooter.fireHoldTimer = Math.max(shooter.fireHoldTimer || 0, 0.24);
      shooter.weaponRecoil = 0.12;
      shooter.radarPingTimer = 2.0;

      const localId = this.app.net.peerId || 'local';
      if (shooter.id === localId) {
        this.recoilOffset = Math.min(0.14, this.recoilOffset + w.recoil);
        this.camShake = Math.min(0.24, this.camShake + w.recoil * 1.3);
      }

      // Compute origin at weapon muzzle + exact world muzzle point for visual tracers
      const bodySin = Math.sin(shooter.yaw);
      const bodyCos = Math.cos(shooter.yaw);
      const origin = new THREE.Vector3(
        shooter.pos.x + bodySin * 0.52 - bodyCos * 0.20,
        shooter.pos.y + (shooter.isCrouching ? 0.92 : 1.28),
        shooter.pos.z + bodyCos * 0.52 + bodySin * 0.20
      );
      const muzzlePos = origin.clone();
      const muzzlePt = (shooter.id === localId) && shooter.rig && shooter.rig.userData.weaponMesh && shooter.rig.userData.weaponMesh.userData.muzzlePoint;
      if (muzzlePt) {
        shooter.rig.updateMatrixWorld(true);
        muzzlePt.getWorldPosition(muzzlePos);
      }

      // Compute crosshair-converged base aim direction along camera aim yaw for humans
      const aimYaw = (!shooter.isBot && shooter.aimYaw !== undefined) ? shooter.aimYaw : shooter.yaw;
      const sinAim = Math.sin(aimYaw);
      const cosAim = Math.cos(aimYaw);
      const cosP = Math.cos(shooter.pitch);
      let baseDir = new THREE.Vector3(sinAim * cosP, Math.sin(shooter.pitch), cosAim * cosP).normalize();

      if (!shooter.isBot) {
        const useRight = shooter.id === localId ? this.camOffsetRight : 0.42;
        const aim = this.findAimHit(shooter, shooter.pitch, w.range, useRight, aimYaw);
        const aimPoint = aim.pivot.clone().addScaledVector(aim.camDir, Math.max(1.5, aim.aimDist));
        baseDir = aimPoint.sub(origin).normalize();
      }

      const botSpreadMult = this.botDifficulty === 'casual' ? 2.5 : (this.botDifficulty === 'veteran' ? 1.15 : 1.75);
      const spread = (isAds ? w.adsSpread : w.spread) * (shooter.isBot ? botSpreadMult : 1.0);
      const hitsByEntity = new Map();

      for (let p = 0; p < w.pellets; p++) {
        const dir = baseDir.clone();
        dir.x += (Math.random() - 0.5) * spread * 2;
        dir.y += (Math.random() - 0.5) * spread * 2;
        dir.z += (Math.random() - 0.5) * spread * 2;
        dir.normalize();

        // Check world cover, explosive barrels, then enemy players/bots
        const maxD = this.map.raycastWorldDistance(origin, dir, w.range);
        let { hitEnt, hitDist } = this.raycastEnemyHit(origin, dir, shooter, maxD, 0.05);
        let hitBarrel = null;

        if (this.map && this.map.barrels) {
          for (let bIdx = 0; bIdx < this.map.barrels.length; bIdx++) {
            const b = this.map.barrels[bIdx];
            if (!b.alive) continue;
            const bHit = this.map.intersectAABB(origin, dir, {
              minX: b.x - 0.55, maxX: b.x + 0.55,
              minY: 0, maxY: 1.35,
              minZ: b.z - 0.55, maxZ: b.z + 0.55
            });
            if (bHit !== null && bHit > 0.05 && bHit < hitDist) {
              hitDist = bHit;
              hitBarrel = b;
              hitEnt = null;
            }
          }
        }

        const endPt = origin.clone().addScaledVector(dir, hitDist);
        let hitType = 'world';

        if (hitEnt) {
          hitType = 'enemy';
          const isHead = endPt.y > hitEnt.pos.y + (hitEnt.isCrouching ? 0.86 : 1.24);
          const dmg = Math.round(w.damage * (isHead ? 1.55 : 1.0));
          const prev = hitsByEntity.get(hitEnt) || { dmg: 0, isHead: false, hitPos: endPt.clone() };
          prev.dmg += dmg;
          prev.isHead = prev.isHead || isHead;
          prev.hitPos.copy(endPt);
          hitsByEntity.set(hitEnt, prev);
        } else if (hitBarrel) {
          hitType = 'barrel';
          hitBarrel.hp -= w.damage;
          if (hitBarrel.hp <= 0) {
            this.detonateBarrel(hitBarrel, shooter);
          }
        }

        // Spawn tracer locally & broadcast
        if (p % 2 === 0) {
          const tracerColor = w.modelType === 'dmr' ? 0x00e5ff : 0xffe082;
          const fxMsg = {
            type: 'SHOT_FX',
            from: [muzzlePos.x, muzzlePos.y, muzzlePos.z],
            to: [endPt.x, endPt.y, endPt.z],
            color: tracerColor,
            modelType: w.modelType,
            shooterId: shooter.id,
            hitType
          };
          this.spawnShotFX(fxMsg.from, fxMsg.to, fxMsg.color, fxMsg.modelType, fxMsg.shooterId, fxMsg.hitType);
          this.app.net.broadcast(fxMsg);
        }
      }

      hitsByEntity.forEach((info, target) => {
        if (info.dmg > 0) {
          this.applyDamage(target, shooter, info.dmg, info.isHead, info.hitPos);
        }
      });

      if (shooter.ammo === 0) {
        this.triggerReloadById(shooter.id);
      }
    }

    detonateBarrel(barrel, attacker) {
      if (!barrel.alive) return;
      barrel.alive = false;
      barrel.mesh.visible = false;
      barrel.respawnTimer = 25;

      this.onBarrelBoom(barrel.id, barrel.x, barrel.y, barrel.z);
      this.app.net.broadcast({ type: 'BARREL_BOOM', id: barrel.id, x: barrel.x, y: barrel.y, z: barrel.z });

      const blastRad = 9.5;
      const bPos = new THREE.Vector3(barrel.x, barrel.y + 0.4, barrel.z);
      this.entities.forEach((ent) => {
        if (!ent.alive || ent.team === attacker.team) return;
        const d = Math.hypot(ent.pos.x - barrel.x, ent.pos.z - barrel.z);
        if (d < blastRad) {
          const dmg = Math.max(15, Math.round(85 * (1 - d / blastRad)));
          const hitPt = new THREE.Vector3(ent.pos.x, ent.pos.y + 1.2, ent.pos.z);
          this.applyDamage(ent, attacker, dmg, dmg >= 55, hitPt, 'Explosive Barrel');
        }
      });
    }

    onBarrelBoom(id, x, y, z) {
      const b = this.map && this.map.barrels ? this.map.barrels.find(item => item.id === id) : null;
      if (b) {
        b.alive = false;
        b.mesh.visible = false;
      }
      const pos = new THREE.Vector3(x, y, z);
      this.spawnExplosion(pos);

      const localId = this.app.net.peerId || 'local';
      const me = this.entities.get(localId);
      const dist = me ? me.pos.distanceTo(pos) : 20;
      this.app.audio.playExplosion(dist);
      if (dist < 28) {
        this.camShake = Math.min(0.45, this.camShake + 0.35 * (1 - dist / 28));
      }
    }

    onBarrelRespawn(id) {
      const b = this.map && this.map.barrels ? this.map.barrels.find(item => item.id === id) : null;
      if (b) {
        b.alive = true;
        b.hp = 35;
        b.mesh.visible = true;
      }
    }

    applyDamage(victim, attacker, dmg, isHead = false, hitPos = null, weaponOverride = null) {
      if (!victim.alive || this.isFinished) return;
      victim.hp = Math.max(0, victim.hp - dmg);
      const isKill = victim.hp <= 0;
      const fxPos = hitPos || new THREE.Vector3(victim.pos.x, victim.pos.y + 1.25, victim.pos.z);

      // Notify attacker for hitmarker & floating damage number
      const localId = this.app.net.peerId || 'local';
      if (attacker.id === localId) {
        this.app.ui.flashHitmarker(isKill, isHead);
        this.app.audio.playHit(isKill, isHead);
        if (this.camera) {
          this.app.ui.spawnDamageNumber(fxPos, dmg, isHead, this.camera);
        }
      } else if (!attacker.isBot) {
        const conn = this.app.net.guestConns.get(attacker.id);
        if (conn && conn.open) {
          conn.send({
            type: 'HIT_CONFIRM',
            isKill,
            isHead,
            dmg,
            hitPos: [fxPos.x, fxPos.y, fxPos.z]
          });
        }
      }

      // Flash damage vignette if local player hit
      if (victim.id === localId) {
        this.app.ui.flashDamageVignette();
      }

      if (isKill) {
        victim.alive = false;
        victim.respawnTimer = GAME_CONFIG.RESPAWN_DELAY;
        victim.deaths++;
        attacker.kills++;

        if (this.mode === 'tdm') {
          if (attacker.team === 'alpha') this.scoreAlpha++;
          else this.scoreBravo++;
        }

        const killMsg = {
          type: 'KILL_EVENT',
          killerId: attacker.id,
          killerName: attacker.username,
          killerTeam: attacker.team,
          victimId: victim.id,
          victimName: victim.username,
          victimTeam: victim.team,
          weaponName: weaponOverride || attacker.weapon.name,
          isHead: !!isHead
        };
        this.onKillEvent(killMsg);
        this.app.net.broadcast(killMsg);

        if (this.mode === 'tdm') {
          const limit = (this.modeCfg && this.modeCfg.scoreLimit) || GAME_CONFIG.SCORE_LIMIT;
          if (this.scoreAlpha >= limit || this.scoreBravo >= limit) {
            this.concludeMatch();
          }
        }
      }
    }

    respawnEntity(ent) {
      const sp = this.getSpawnPoint(ent.team, ent.slot);
      ent.pos.copy(sp);
      ent.targetPos.copy(sp);
      ent.vel.set(0, 0, 0);
      ent.hp = 100;
      ent.alive = true;
      ent.reloading = false;
      ent.weaponRecoil = 0;
      ent.fireHoldTimer = 0;
      ent.isSprinting = false;
      ent.isAds = false;
      ent.isCrouching = false;
      ent.ammo = ent.weapon.magSize;
      ent.yaw = (this.map && this.map.spawnConfig && this.map.spawnConfig[ent.team]) ? this.map.spawnConfig[ent.team].yaw : (ent.team === 'alpha' ? Math.PI : 0);
      ent.aimYaw = ent.yaw;
      if (ent.ai) {
        ent.ai.path = [];
        ent.ai.wpIndex = this.map ? this.map.getNearestWaypointIndex(ent.pos) : 0;
      }
      ent.rig.visible = true;
    }

    spawnShotFX(fromArr, toArr, color, modelType, shooterId, hitType = 'world') {
      const from = new THREE.Vector3(fromArr[0], fromArr[1], fromArr[2]);
      const to = new THREE.Vector3(toArr[0], toArr[1], toArr[2]);

      // Muzzle flash & kickback on shooter rig
      const shooter = this.entities.get(shooterId);
      if (shooter) {
        shooter.flashTimer = 0.065;
        shooter.fireHoldTimer = Math.max(shooter.fireHoldTimer || 0, 0.24);
        shooter.weaponRecoil = 0.12;
        shooter.radarPingTimer = 2.0;
      }

      // Sound with spatial distance attenuation
      const localId = this.app.net.peerId || 'local';
      const me = this.entities.get(localId);
      const dist = me ? me.pos.distanceTo(from) : 0;
      this.app.audio.playShot(modelType, dist);

      // Glowing Firezone-style bullet tracer
      const isDmr = modelType === 'dmr';
      const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
      const mat = new THREE.LineBasicMaterial({ color: color || 0xffe082, transparent: true, opacity: 0.92 });
      const line = new THREE.Line(geo, mat);
      this.scene.add(line);
      this.tracers.push({ line, life: isDmr ? 0.15 : 0.085, maxLife: isDmr ? 0.15 : 0.085 });

      // Pooled spherical muzzle flash glow (zero per-shot GPU allocation)
      const flashSphere = this.sharedFx
        ? new THREE.Mesh(this.sharedFx.flashGeo, this.sharedFx.flashMat)
        : new THREE.Mesh(
          new THREE.SphereGeometry(0.15, 6, 6),
          new THREE.MeshBasicMaterial({ color: 0xffc107, transparent: true, opacity: 0.9 })
        );
      flashSphere.position.copy(from);
      this.scene.add(flashSphere);
      this.flashes.push({ mesh: flashSphere, life: 0.05, grow: false, shared: !!this.sharedFx });

      // Color-coded impact particles (Red on enemy, Amber on barrel, Sand/Dust on cover)
      if (hitType === 'enemy') this.spawnImpact(to, 0xff5252, 5);
      else if (hitType === 'barrel') this.spawnImpact(to, 0xffab00, 6);
      else this.spawnImpact(to, 0xd7ccc8, 3);
    }

    spawnImpact(pos, color = 0xffab00, count = 4) {
      let geo, mat, shared = false;
      if (this.sharedFx) {
        shared = true;
        geo = this.sharedFx.impactGeo;
        mat = this.sharedFx.impactMats[color] || (this.sharedFx.impactMats[color] = new THREE.MeshBasicMaterial({ color }));
      } else {
        geo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
        mat = new THREE.MeshBasicMaterial({ color });
      }
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(geo, mat);
        m.position.copy(pos);
        const vel = new THREE.Vector3(
          (Math.random() - 0.5) * 5.5,
          1.4 + Math.random() * 4.2,
          (Math.random() - 0.5) * 5.5
        );
        this.scene.add(m);
        this.particles.push({ mesh: m, vel, life: 0.32 + Math.random() * 0.18, maxLife: 0.5, shared });
      }
    }

    spawnExplosion(pos) {
      this.spawnImpact(pos, 0xff5722, 16);
      this.spawnImpact(pos, 0xffeb3b, 10);
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(2.0, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0xff6d00, transparent: true, opacity: 0.85 })
      );
      sphere.position.copy(pos);
      this.scene.add(sphere);
      this.flashes.push({ mesh: sphere, life: 0.25, grow: true });
    }

    onKillEvent(msg) {
      this.app.ui.pushKillFeed(msg);
      const localId = this.app.net.peerId || 'local';
      if (msg.victimId === localId) {
        this.streakCount = 0;
        document.getElementById('respawn-killer-text').textContent = `Eliminated by ${msg.killerName} (${msg.weaponName})`;
        document.getElementById('respawn-overlay').classList.remove('hidden');
      } else if (msg.killerId === localId) {
        this.streakCount += 1;
        const labels = { 2: 'DOUBLE KILL', 3: 'TRIPLE KILL', 4: 'QUAD KILL', 5: 'RAMPAGE' };
        const text = labels[this.streakCount] || (this.streakCount > 5 ? `${this.streakCount} KILL STREAK` : '');
        if (text) {
          const el = document.getElementById('hud-streak-banner');
          el.textContent = text;
          el.classList.add('show');
          clearTimeout(this.streakTimer);
          this.streakTimer = setTimeout(() => el.classList.remove('show'), 2200);
        }
      }
    }

    broadcastSnapshot() {
      const list = [];
      this.entities.forEach((e) => {
        list.push({
          id: e.id,
          x: +e.pos.x.toFixed(2),
          y: +e.pos.y.toFixed(2),
          z: +e.pos.z.toFixed(2),
          yaw: +e.yaw.toFixed(2),
          hp: e.hp,
          alive: e.alive,
          rt: +e.respawnTimer.toFixed(1),
          ammo: e.ammo,
          rld: e.reloading,
          rldT: +e.reloadTimer.toFixed(2),
          spd: +e.movingSpeed.toFixed(1),
          spr: e.isSprinting ? 1 : 0,
          ads: e.isAds ? 1 : 0,
          cr: e.isCrouching ? 1 : 0,
          fir: e.fireHoldTimer > 0.02 ? 1 : 0,
          k: e.kills,
          d: e.deaths
        });
      });

      const cpList = (this.map && this.map.controlPoints)
        ? this.map.controlPoints.map(c => ({ o: c.owner, p: Math.round(c.progress), x: c.contested ? 1 : 0 }))
        : [];

      this.app.net.broadcast({
        type: 'MATCH_SNAPSHOT',
        sa: this.scoreAlpha,
        sb: this.scoreBravo,
        t: Math.ceil(this.timeRemaining),
        cp: cpList,
        e: list
      });
    }

    applySnapshot(snap) {
      this.scoreAlpha = snap.sa;
      this.scoreBravo = snap.sb;
      this.timeRemaining = snap.t;
      if (snap.cp && this.map && this.map.controlPoints) {
        snap.cp.forEach((s, idx) => {
          const cp = this.map.controlPoints[idx];
          if (cp) {
            cp.owner = s.o;
            cp.progress = s.p;
            cp.contested = !!s.x;
          }
        });
      }
      const localId = this.app.net.peerId || 'local';

      (snap.e || []).forEach(s => {
        const ent = this.entities.get(s.id);
        if (!ent) return;
        if (s.id === localId) {
          if (s.hp < ent.hp) this.app.ui.flashDamageVignette();
          if (!ent.reloading && s.rld) this.app.audio.playReload();
          else if (ent.reloading && !s.rld && s.alive) this.app.audio.playReloadComplete();
        }
        ent.targetPos.set(s.x, s.y, s.z);
        if (!ent.alive && s.alive) {
          ent.pos.set(s.x, s.y, s.z);
        }
        ent.targetYaw = s.yaw;
        ent.hp = s.hp;
        ent.alive = s.alive;
        ent.respawnTimer = s.rt;
        ent.ammo = s.ammo;
        ent.reloading = s.rld;
        ent.reloadTimer = s.rldT;
        ent.movingSpeed = s.spd;
        if (s.id !== localId) {
          ent.isSprinting = !!s.spr;
          ent.isAds = !!s.ads;
          ent.isCrouching = !!s.cr;
          if (s.fir) ent.fireHoldTimer = Math.max(ent.fireHoldTimer || 0, 0.2);
        }
        ent.kills = s.k;
        ent.deaths = s.d;
      });
    }

    concludeMatch() {
      if (this.isFinished) return;
      let winner = 'draw';
      if (this.scoreAlpha > this.scoreBravo) winner = 'alpha';
      else if (this.scoreBravo > this.scoreAlpha) winner = 'bravo';

      const scoreboard = [];
      this.entities.forEach(e => {
        scoreboard.push({
          id: e.id,
          username: e.username,
          team: e.team,
          weapon: e.weapon.name,
          kills: e.kills,
          deaths: e.deaths
        });
      });
      scoreboard.sort((a, b) => b.kills - a.kills);

      const endMsg = {
        type: 'MATCH_END',
        winner,
        scoreAlpha: this.scoreAlpha,
        scoreBravo: this.scoreBravo,
        scoreboard
      };
      this.app.net.broadcast(endMsg);
      this.finishMatch(endMsg);
    }

    finishMatch(endMsg) {
      this.isFinished = true;
      this.setPaused(false);
      if (document.pointerLockElement) {
        try { document.exitPointerLock(); } catch (e) { }
      }
      document.getElementById('respawn-overlay').classList.add('hidden');
      document.getElementById('mobile-controls').classList.add('hidden');

      // Persist local stats
      const localId = this.app.net.peerId || 'local';
      const myRow = (endMsg.scoreboard || []).find(r => r.id === localId);
      const prof = this.app.storage.data.profile;
      prof.matches += 1;
      if (endMsg.winner === 'alpha') prof.wins += 1;
      if (myRow) {
        prof.kills += myRow.kills;
        prof.deaths += myRow.deaths;
      }
      this.app.storage.save();

      this.app.ui.showMatchResults(endMsg, myRow);
    }

    updateVisuals(dt, localEnt) {
      const nowSec = performance.now() * 0.001;
      this.entities.forEach((ent) => {
        ent.rig.visible = ent.alive;
        if (ent.contactShadow) ent.contactShadow.visible = ent.alive;
        if (!ent.alive) return;

        ent.rig.position.copy(ent.pos);
        ent.rig.rotation.y = ent.yaw;

        // Ground contact AO shadow directly under player's boots
        const groundY = this.map ? this.map.getGroundHeight(ent.pos.x, ent.pos.z, ent.pos.y, 0.35) : 0;
        if (ent.contactShadow) {
          const clearance = Math.max(0, ent.pos.y - groundY);
          ent.contactShadow.position.set(ent.pos.x, groundY + 0.025, ent.pos.z);
          ent.contactShadow.rotation.z = ent.yaw;
          const sScale = 1 + clearance * 0.14;
          ent.contactShadow.scale.set(sScale, sScale, 1);
          ent.contactShadow.material.opacity = 0.72 * Math.max(0.18, 1 - clearance * 0.45);
        }

        if (ent.wasOnGround === undefined) ent.wasOnGround = ent.onGround;
        if (!ent.wasOnGround && ent.onGround) ent.landSpring = 0.16;
        ent.wasOnGround = ent.onGround;
        ent.landSpring = Math.max(0, (ent.landSpring || 0) - dt * 0.90);
        ent.fireHoldTimer = Math.max(0, (ent.fireHoldTimer || 0) - dt);

        const ud = ent.rig.userData;
        const lerpRate = Math.min(1, dt * 22);
        const strideBlend = Math.min(1, ent.movingSpeed / 3.4);
        const fwdSign = (ent.localFwd !== undefined && ent.localFwd < -0.15) ? -1 : 1;
        const strafeVal = Math.max(-1, Math.min(1, ent.localRight || 0));
        const strafeLean = strafeVal * 0.10;
        const isFiringPose = !ent.isSprinting && !ent.reloading && (
          ent.fireHoldTimer > 0 ||
          ent.flashTimer > 0 ||
          (ent === localEnt && this.mouseDown && !this.isPaused && ent.ammo > 0)
        );
        const isCombatStance = isFiringPose || ent.isAds;

        // Balanced symmetric shoulder-width tactical ready idle stance
        let targetLeftHip = -0.025, targetRightHip = -0.025;
        let targetLeftKnee = 0.05, targetRightKnee = 0.05;
        let targetLeftAnkle = -0.025, targetRightAnkle = -0.025;
        let targetHipSplay = 0.050, targetToeOut = 0.055, targetHipYaw = -0.05;
        let torsoLean = 0.02, torsoTwist = 0.04, torsoRoll = 0;

        if (!ent.onGround) {
          // Multi-stage jump pose responding to ascent vs descent velocity
          const vy = ent.vel ? ent.vel.y : 0;
          if (vy > 1.5) {
            targetLeftHip = -0.54;
            targetRightHip = 0.18;
            targetLeftKnee = 0.92;
            targetRightKnee = 0.26;
            targetLeftAnkle = -0.22;
            targetRightAnkle = -0.26;
            targetHipSplay = 0.032;
            torsoLean = 0.16;
            torsoTwist = 0.08;
          } else {
            targetLeftHip = -0.26;
            targetRightHip = -0.22;
            targetLeftKnee = 0.52;
            targetRightKnee = 0.48;
            targetLeftAnkle = -0.18;
            targetRightAnkle = -0.18;
            targetHipSplay = 0.038;
            torsoLean = 0.09;
            torsoTwist = 0.0;
          }
        } else if (ent.movingSpeed > 0.25) {
          const walkFire = isCombatStance && !ent.isSprinting;
          const isCr = !!ent.isCrouching;
          const freq = (ent.isSprinting ? 12.6 : (isCr ? 7.6 : (walkFire ? 9.8 : 8.8))) * (0.68 + strideBlend * 0.32);
          const strideAmp = (ent.isSprinting ? 0.56 : (isCr ? 0.30 : (walkFire ? 0.30 : 0.36))) * strideBlend;
          const kneeAmp = (ent.isSprinting ? 0.84 : (isCr ? 0.32 : (walkFire ? 0.44 : 0.54))) * strideBlend;
          const kneeBase = isCr ? 1.38 : (walkFire ? 0.24 : 0.12);
          ent.walkPhase += dt * freq * fwdSign;
          const s = Math.sin(ent.walkPhase);
          const c = Math.cos(ent.walkPhase);

          // Forward-biased heel-toe gait (crouch & walk-fire use deep braced combat base)
          targetLeftHip = (isCr ? -0.94 : (walkFire ? -0.10 : -0.05)) * strideBlend + s * strideAmp;
          targetRightHip = (isCr ? -0.94 : (walkFire ? -0.10 : -0.05)) * strideBlend - s * strideAmp;
          targetLeftKnee = (kneeBase + Math.max(0, -c) * kneeAmp + Math.max(0, s) * 0.18) * strideBlend + 0.06 * (1 - strideBlend);
          targetRightKnee = (kneeBase + Math.max(0, c) * kneeAmp + Math.max(0, -s) * 0.18) * strideBlend + 0.06 * (1 - strideBlend);

          const ankleGain = isCr ? -0.92 : -0.82;
          targetLeftAnkle = Math.max(-0.58, Math.min(0.45, ankleGain * (targetLeftHip + targetLeftKnee) - c * 0.06));
          targetRightAnkle = Math.max(-0.58, Math.min(0.45, ankleGain * (targetRightHip + targetRightKnee) + c * 0.06));

          targetHipSplay = isCr ? 0.036 : (walkFire ? 0.040 : 0.008);
          targetToeOut = walkFire ? 0.050 : 0.030;
          targetHipYaw = strafeVal * (walkFire ? 0.28 : 0.22) * fwdSign * strideBlend;

          const walkLean = isCr ? 0.24 : (walkFire ? 0.125 : 0.07);
          torsoLean = (ent.isSprinting ? 0.25 : walkLean) * strideBlend + Math.min(0.08, -(ent.pitch || 0) * 0.14);
          torsoTwist = -targetHipYaw * 0.65 + (ent.isSprinting ? c * 0.14 : (walkFire ? -0.09 + c * 0.04 : c * 0.075)) * strideBlend;
          torsoRoll = strafeLean + s * (ent.isSprinting ? 0.04 : 0.018) * strideBlend;
        } else {
          // Grounded idle or deep tactical one-knee combat crouch
          const idleBreathe = Math.sin(nowSec * 2.2 + (ent.slot || 0) * 1.1);
          if (ent.isCrouching) {
            targetLeftHip = -1.24; targetRightHip = -0.16;
            targetLeftKnee = 1.36; targetRightKnee = 1.48;
            targetLeftAnkle = -0.12; targetRightAnkle = -0.60;
            targetHipSplay = 0.036;
            torsoLean = 0.22 + idleBreathe * 0.010;
            torsoTwist = -0.12;
          } else if (isCombatStance) {
            targetLeftHip = -0.06; targetRightHip = -0.06;
            targetLeftKnee = 0.14; targetRightKnee = 0.14;
            targetLeftAnkle = -0.08; targetRightAnkle = -0.08;
            targetHipSplay = 0.038;
            torsoLean = 0.08 + idleBreathe * 0.010;
            torsoTwist = -0.08;
          } else {
            torsoLean = 0.02 + idleBreathe * 0.010;
            torsoTwist = 0.04;
          }
          torsoRoll = 0;
        }

        // Landing knee shock absorption
        const landBend = ent.landSpring || 0;
        targetLeftKnee += landBend * 2.1;
        targetRightKnee += landBend * 2.1;

        const effSplay = Math.max(-0.15, targetHipSplay - (ud.bindHipSplay || 0));
        ud.leftLeg.hipJoint.rotation.x += (targetLeftHip - ud.leftLeg.hipJoint.rotation.x) * lerpRate;
        ud.rightLeg.hipJoint.rotation.x += (targetRightHip - ud.rightLeg.hipJoint.rotation.x) * lerpRate;
        ud.leftLeg.hipJoint.rotation.z += (effSplay - ud.leftLeg.hipJoint.rotation.z) * lerpRate;
        ud.rightLeg.hipJoint.rotation.z += (-effSplay - ud.rightLeg.hipJoint.rotation.z) * lerpRate;
        ud.leftLeg.hipJoint.rotation.y += (targetToeOut - ud.leftLeg.hipJoint.rotation.y) * lerpRate;
        ud.rightLeg.hipJoint.rotation.y += (-targetToeOut - ud.rightLeg.hipJoint.rotation.y) * lerpRate;

        ud.leftLeg.knee.rotation.x += (targetLeftKnee - ud.leftLeg.knee.rotation.x) * lerpRate;
        ud.rightLeg.knee.rotation.x += (targetRightKnee - ud.rightLeg.knee.rotation.x) * lerpRate;
        if (ud.leftLeg.ankle) {
          ud.leftLeg.ankle.rotation.x += (targetLeftAnkle - ud.leftLeg.ankle.rotation.x) * lerpRate;
          ud.leftLeg.ankle.rotation.z += (-effSplay - ud.leftLeg.ankle.rotation.z) * lerpRate;
        }
        if (ud.rightLeg.ankle) {
          ud.rightLeg.ankle.rotation.x += (targetRightAnkle - ud.rightLeg.ankle.rotation.x) * lerpRate;
          ud.rightLeg.ankle.rotation.z += (effSplay - ud.rightLeg.ankle.rotation.z) * lerpRate;
        }

        // Exact kinematic boot-to-floor grounding so soles stay firmly planted in idle, walk, crouch-fire, and landing
        const thighLen = 0.45, shinLen = 0.42, soleOffset = 0.076;
        const dropL = (thighLen * Math.cos(ud.leftLeg.hipJoint.rotation.x) + shinLen * Math.cos(ud.leftLeg.hipJoint.rotation.x + ud.leftLeg.knee.rotation.x)) * Math.cos(ud.leftLeg.hipJoint.rotation.z) + soleOffset;
        const dropR = (thighLen * Math.cos(ud.rightLeg.hipJoint.rotation.x) + shinLen * Math.cos(ud.rightLeg.hipJoint.rotation.x + ud.rightLeg.knee.rotation.x)) * Math.cos(ud.rightLeg.hipJoint.rotation.z) + soleOffset;
        const exactGroundHipY = ent.onGround ? (Math.max(dropL, dropR) - 0.005) : 0.915;
        ud.hips.position.y += (exactGroundHipY - ud.hips.position.y) * Math.min(1, dt * 22);

        ud.hips.rotation.y += (targetHipYaw - ud.hips.rotation.y) * lerpRate;
        ud.torso.rotation.x += (torsoLean - ud.torso.rotation.x) * lerpRate;
        ud.torso.rotation.y += (torsoTwist - ud.torso.rotation.y) * lerpRate;
        ud.torso.rotation.z += (torsoRoll - ud.torso.rotation.z) * lerpRate;

        // Head aim-pitch tracking when in combat aim/fire; relaxed level poise during free orbit exploration
        const crouchHeadOff = ent.isCrouching ? -0.15 : -0.02;
        const targetHeadPitch = isCombatStance ? Math.max(-0.42, Math.min(0.42, -(ent.pitch || 0) * 0.52 + (ent.isCrouching ? -0.10 : 0))) : crouchHeadOff;
        ud.head.rotation.x += (targetHeadPitch - ud.head.rotation.x) * lerpRate;
        ud.head.rotation.y += (-ud.torso.rotation.y * 0.85 - ud.head.rotation.y) * lerpRate;

        // CoD / Free Fire Weapon Mount States:
        // 1. Reload tilt
        // 2. Tactical Sprint (angled across chest in two hands, cannot fire)
        // 3. Firing / ADS (tight shoulder-weld aim line)
        // 4. Walk / Idle Low-Ready (lowered across front chest/waist cleanly in BOTH hands)
        ent.weaponRecoil = Math.max(0, (ent.weaponRecoil || 0) - dt * 1.1);
        const pitchAim = Math.max(-0.38, Math.min(0.38, -(ent.pitch || 0) * 0.48));
        const sprintCarry = ent.isSprinting && !ent.isAds && !ent.reloading && ent.movingSpeed > 3.2;
        const jumpDip = !ent.onGround ? -0.02 : 0;

        const baseWz = (ud.chestFrontZ || 0.14) + 0.088;
        let tgtWx = -0.034, tgtWy = 0.190 + jumpDip, tgtWz = baseWz - ent.weaponRecoil * 0.4;
        let tgtRx = 0.32 + (isCombatStance ? pitchAim * 0.3 : 0), tgtRy = 0.92, tgtRz = 0.14;

        if (ent.reloading) {
          tgtWx = -0.065; tgtWy = 0.19; tgtWz = baseWz + 0.015;
          tgtRx = 0.40; tgtRy = 0.48; tgtRz = -0.32;
        } else if (sprintCarry) {
          const pBob = Math.sin(ent.walkPhase) * 0.026;
          tgtWx = -0.045; tgtWy = 0.21 + Math.abs(pBob) * 0.7; tgtWz = baseWz + 0.015;
          tgtRx = -0.44 + pBob * 1.4; tgtRy = 0.88; tgtRz = -0.20;
        } else if (isFiringPose || ent.isAds) {
          const wfBob = ent.movingSpeed > 0.3 ? Math.sin(ent.walkPhase * 2) * 0.008 : 0;
          tgtWx = -0.105; tgtWy = 0.285 + wfBob + jumpDip; tgtWz = baseWz + 0.075 - ent.weaponRecoil * 0.75;
          tgtRx = pitchAim - ent.weaponRecoil * 0.9; tgtRy = 0.06; tgtRz = 0.0;
        } else if (ent.movingSpeed > 0.3) {
          tgtWx = -0.034 - Math.cos(ent.walkPhase) * 0.015;
          tgtWy = 0.180 - Math.abs(Math.sin(ent.walkPhase)) * 0.016 + jumpDip;
          tgtRx = 0.34 + Math.sin(ent.walkPhase) * 0.045;
          tgtRy = 0.90; tgtRz = 0.12;
        } else {
          tgtWy = 0.190 + Math.sin(nowSec * 2.2 + (ent.slot || 0) * 1.1) * 0.004 + jumpDip;
        }

        const mountLerp = (isFiringPose || ent.isAds) ? Math.min(1, dt * 30) : lerpRate;
        ud.weaponMount.rotation.order = 'YXZ';
        ud.weaponMount.position.x += (tgtWx - ud.weaponMount.position.x) * mountLerp;
        ud.weaponMount.position.y += (tgtWy - ud.weaponMount.position.y) * mountLerp;
        ud.weaponMount.position.z += (tgtWz - ud.weaponMount.position.z) * mountLerp;
        ud.weaponMount.rotation.x += (tgtRx - ud.weaponMount.rotation.x) * mountLerp;
        ud.weaponMount.rotation.y += (tgtRy - ud.weaponMount.rotation.y) * mountLerp;
        ud.weaponMount.rotation.z += (tgtRz - ud.weaponMount.rotation.z) * mountLerp;

        ModelFactory.solveRigArms(ud, !!ent.reloading);

        // Muzzle flash
        const wUd = ud.weaponMesh.userData;
        if (ent.flashTimer > 0) {
          ent.flashTimer -= dt;
          wUd.flash.visible = true;
          wUd.flash.rotation.z = Math.random() * Math.PI;
        } else {
          wUd.flash.visible = false;
        }

        // Update nameplate HP bar
        if (ent.nameplate) {
          ent.nameplate.userData.draw(ent.hp);
        }
      });

      // Decay tracers, muzzle spheres & gravity-affected impact particles
      for (let i = this.tracers.length - 1; i >= 0; i--) {
        const tr = this.tracers[i];
        tr.life -= dt;
        tr.line.material.opacity = Math.max(0, tr.life / (tr.maxLife || 0.09));
        if (tr.life <= 0) {
          this.scene.remove(tr.line);
          tr.line.geometry.dispose();
          tr.line.material.dispose();
          this.tracers.splice(i, 1);
        }
      }
      for (let i = this.flashes.length - 1; i >= 0; i--) {
        const fl = this.flashes[i];
        fl.life -= dt;
        if (fl.grow) fl.mesh.scale.multiplyScalar(1 + dt * 7);
        if (fl.life <= 0) {
          this.scene.remove(fl.mesh);
          if (!fl.shared) {
            fl.mesh.geometry.dispose();
            fl.mesh.material.dispose();
          }
          this.flashes.splice(i, 1);
        }
      }
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.life -= dt;
        pt.vel.y -= 14 * dt;
        pt.mesh.position.addScaledVector(pt.vel, dt);
        pt.mesh.scale.setScalar(Math.max(0.05, pt.life / (pt.maxLife || 0.4)));
        if (pt.life <= 0) {
          this.scene.remove(pt.mesh);
          if (!pt.shared) {
            pt.mesh.geometry.dispose();
            pt.mesh.material.dispose();
          }
          this.particles.splice(i, 1);
        }
      }

      // Recoil & screen shake recovery
      this.recoilOffset = Math.max(0, this.recoilOffset - dt * 0.35);
      this.camShake = Math.max(0, this.camShake - dt * 1.45);
    }

    isCloseAimActive(localEnt) {
      if (!localEnt) return false;
      const isFiringActive = !!(
        localEnt.alive &&
        !localEnt.isSprinting &&
        !localEnt.reloading &&
        (localEnt.fireHoldTimer > 0 || (this.mouseDown && !this.isPaused && localEnt.ammo > 0))
      );
      return !!(this.adsDown && !this.isPaused) || isFiringActive;
    }

    updateCamera(dt, localEnt) {
      if (!localEnt) return;
      const adsLike = this.isCloseAimActive(localEnt);
      const baseFov = Number(this.app.storage.data.settings.fov || 58);
      const targetFov = adsLike ? Math.max(36, baseFov - 13) : baseFov;
      const zoomRate = adsLike ? Math.min(1, dt * 20) : Math.min(1, dt * 14);
      this.camera.fov += (targetFov - this.camera.fov) * zoomRate;
      this.camera.updateProjectionMatrix();

      const targetOffsetR = adsLike ? 0.44 : 0.28;
      this.camOffsetRight += (targetOffsetR - this.camOffsetRight) * Math.min(1, dt * 18);
      this.camEyeH += ((localEnt.isCrouching ? 0.94 : 1.36) - this.camEyeH) * Math.min(1, dt * 14);

      const effectivePitch = Math.max(-0.85, Math.min(0.62, this.pitch + this.recoilOffset));
      const sinY = Math.sin(this.yaw);
      const cosY = Math.cos(this.yaw);
      const cosP = Math.cos(effectivePitch);

      const pivot = this.getCameraPivot(localEnt.pos, this.yaw, this.tmpVec1, this.camOffsetRight, this.camEyeH);

      const desiredDist = adsLike ? 2.08 : 3.68;
      const backDir = this.tmpVec2.set(-sinY * cosP, -Math.sin(effectivePitch), -cosY * cosP).normalize();

      // Prevent camera from clipping inside walls or floor + apply camera shake
      const safeDist = Math.max(0.75, this.map.raycastWorldDistance(pivot, backDir, desiredDist) - 0.28);
      this.camera.position.copy(pivot).addScaledVector(backDir, safeDist);
      if (this.camShake > 0.001) {
        this.camera.position.x += (Math.random() - 0.5) * this.camShake;
        this.camera.position.y += (Math.random() - 0.5) * this.camShake;
      }
      const floorClamp = localEnt.pos.y + 0.30;
      if (this.camera.position.y < floorClamp) this.camera.position.y = floorClamp;

      const lookTarget = this.tmpVec3.set(
        pivot.x + sinY * cosP * 28,
        pivot.y + Math.sin(effectivePitch) * 28,
        pivot.z + cosY * cosP * 28
      );
      this.camera.lookAt(lookTarget);
    }

    updateHUD(localEnt, dt = 0.016) {
      const m = this.hudMemo;
      if (m.sA !== this.scoreAlpha) {
        m.sA = this.scoreAlpha;
        document.getElementById('hud-score-alpha').textContent = this.scoreAlpha;
      }
      if (m.sB !== this.scoreBravo) {
        m.sB = this.scoreBravo;
        document.getElementById('hud-score-bravo').textContent = this.scoreBravo;
      }

      const secTotal = Math.floor(this.timeRemaining);
      if (m.sec !== secTotal) {
        m.sec = secTotal;
        const mins = Math.floor(secTotal / 60);
        const secs = secTotal % 60;
        document.getElementById('hud-timer').textContent =
          String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
      }

      if (localEnt) {
        const hpCeil = Math.ceil(localEnt.hp);
        if (m.hp !== hpCeil) {
          m.hp = hpCeil;
          document.getElementById('hud-hp-val').textContent = hpCeil;
          document.getElementById('hud-hp-fill').style.width = `${Math.max(0, hpCeil)}%`;
        }
        if (m.wpn !== localEnt.weapon.name) {
          m.wpn = localEnt.weapon.name;
          document.getElementById('hud-weapon-name').textContent = localEnt.weapon.name;
          document.getElementById('hud-ammo-max').textContent = localEnt.weapon.magSize;
        }
        const ammoText = localEnt.reloading ? 'RLD' : String(localEnt.ammo);
        const ammoLow = !localEnt.reloading && localEnt.ammo <= Math.ceil(localEnt.weapon.magSize * 0.25);
        if (m.ammo !== ammoText || m.ammoLow !== ammoLow) {
          m.ammo = ammoText;
          m.ammoLow = ammoLow;
          const ammoEl = document.getElementById('hud-ammo-cur');
          ammoEl.textContent = ammoText;
          ammoEl.classList.toggle('hud-ammo-low', ammoLow);
        }
        const rldPct = localEnt.reloading
          ? Math.round(Math.max(0, Math.min(100, (1 - localEnt.reloadTimer / localEnt.weapon.reloadTime) * 100)))
          : 0;
        if (m.rldPct !== rldPct) {
          m.rldPct = rldPct;
          document.getElementById('hud-reload-fill').style.width = `${rldPct}%`;
        }

        // Respawn overlay
        if (m.alive !== localEnt.alive || !localEnt.alive) {
          const respEl = document.getElementById('respawn-overlay');
          if (!localEnt.alive) {
            if (m.alive !== false) respEl.classList.remove('hidden');
            const rSec = Math.max(0.1, localEnt.respawnTimer).toFixed(1);
            if (m.rSec !== rSec) {
              m.rSec = rSec;
              document.getElementById('respawn-timer-text').textContent = `Respawning in ${rSec}s...`;
            }
          } else if (m.alive !== true) {
            respEl.classList.add('hidden');
          }
          m.alive = localEnt.alive;
        }

        // Dynamic crosshair bloom & crisp enemy-lock color state
        const adsLike = this.isCloseAimActive(localEnt);
        const gap = Math.round(((adsLike ? 1.5 : (localEnt.movingSpeed > 1 ? 5.5 : 2.5)) + this.recoilOffset * 44) * 10) / 10;
        if (m.chGap !== gap) {
          m.chGap = gap;
          document.getElementById('ch-top').style.transform = `translateY(${-gap}px)`;
          document.getElementById('ch-bot').style.transform = `translateY(${gap}px)`;
          document.getElementById('ch-left').style.transform = `translateX(${-gap}px)`;
          document.getElementById('ch-right').style.transform = `translateX(${gap}px)`;
        }

        const lockState = !!(localEnt.alive && !this.isPaused && this.frameAimEnemy);
        if (this.crosshairEl && m.chLock !== lockState) {
          m.chLock = lockState;
          this.crosshairEl.classList.toggle('enemy-lock', lockState);
        }

        // Scroll horizontal bearing compass seamlessly with camera yaw
        if (this.compassTrackEl) {
          const headingDeg = (((Math.PI - this.yaw) * 180 / Math.PI) % 360 + 360) % 360;
          const offsetPx = Math.round(((6 + headingDeg / 15) * 30 + 15) * 2) / 2;
          if (m.compPx !== offsetPx) {
            m.compPx = offsetPx;
            this.compassTrackEl.style.transform = `translateX(${-offsetPx.toFixed(1)}px)`;
          }
        }

        // Update Top-Right Kills Counter, HP Color & Free Fire Circular Button States
        const hc = this.hudControlsCache;
        if (hc) {
          if (hc.kills) hc.kills.textContent = localEnt.kills;
          if (hc.hpFill) {
            hc.hpFill.style.background = localEnt.hp <= 30
              ? 'linear-gradient(90deg, #ff3e6e, #fb7185)'
              : 'linear-gradient(90deg, #2de8a6, #48eeff)';
          }
          const isFiringNow = !!(this.mouseDown || (localEnt.fireHoldTimer > 0 && !localEnt.isSprinting));
          const isMovingNow = localEnt.movingSpeed > 0.35;
          if (hc.shoot) hc.shoot.classList.toggle('active', isFiringNow);
          if (hc.shootLeft) hc.shootLeft.classList.toggle('active', isFiringNow);
          if (hc.ads) hc.ads.classList.toggle('active', !!this.adsDown);
          if (hc.sprint) hc.sprint.classList.toggle('active', !!localEnt.isSprinting || !!this.mobileSprint);
          if (hc.crouch) hc.crouch.classList.toggle('active', !!localEnt.isCrouching);
          if (hc.jump) hc.jump.classList.toggle('active', !localEnt.onGround);
          if (hc.reload) hc.reload.classList.toggle('active', !!localEnt.reloading);

          if (hc.capBar && hc.capLabel && hc.capFill) {
            let activeCp = null;
            if (this.mode === 'cpc' && localEnt.alive && this.map && this.map.controlPoints) {
              for (let i = 0; i < this.map.controlPoints.length; i++) {
                const cp = this.map.controlPoints[i];
                if (Math.abs(localEnt.pos.y - cp.y) <= 3.4) {
                  const dx = localEnt.pos.x - cp.x;
                  const dz = localEnt.pos.z - cp.z;
                  if (dx * dx + dz * dz <= cp.radius * cp.radius) {
                    activeCp = cp;
                    break;
                  }
                }
              }
            }
            if (activeCp) {
              const pct = Math.round(Math.abs(activeCp.progress));
              const stateCls = activeCp.contested ? 'contested' : (activeCp.progress >= 0 ? 'alpha' : 'bravo');
              hc.capBar.className = `hud-capture-bar ${stateCls}`;
              hc.capLabel.textContent = activeCp.contested
                ? `POINT ${activeCp.id} · CONTESTED`
                : (activeCp.owner === 'alpha' && pct >= 100
                  ? `POINT ${activeCp.id} · SECURED`
                  : `CAPTURING ${activeCp.id} · ${pct}%`);
              hc.capFill.style.width = `${Math.max(4, pct)}%`;
            } else {
              hc.capBar.className = 'hud-capture-bar hidden';
            }
          }

          if (hc.pcMove) hc.pcMove.classList.toggle('active', isMovingNow);
          if (hc.pcSprint) hc.pcSprint.classList.toggle('active', !!localEnt.isSprinting);
          if (hc.pcCrouch) hc.pcCrouch.classList.toggle('active', !!localEnt.isCrouching);
          if (hc.pcJump) hc.pcJump.classList.toggle('active', !localEnt.onGround);
          if (hc.pcFire) hc.pcFire.classList.toggle('active', isFiringNow);
          if (hc.pcAds) hc.pcAds.classList.toggle('active', !!this.adsDown);
          if (hc.pcReload) hc.pcReload.classList.toggle('active', !!localEnt.reloading);
          if (hc.pcScore) hc.pcScore.classList.toggle('active', !!this.keys['Tab']);
        }
      }

      // Update Top-Center Mode Status & Control Point A/B/C Indicators
      const statusEl = document.getElementById('hud-match-status');
      if (statusEl) {
        if (this.mode === 'cpc' && this.map && this.map.controlPoints && this.map.controlPoints.length >= 3) {
          const badges = this.map.controlPoints.map(cp => {
            const cls = cp.contested ? 'contested' : cp.owner;
            return `<span class="hud-cp-pill ${cls}">${cp.id}</span>`;
          }).join('');
          if (this.lastCpHtml !== badges) {
            this.lastCpHtml = badges;
            statusEl.innerHTML = badges;
          }
        } else {
          const lbl = `TDM · ${(this.modeCfg && this.modeCfg.scoreLimit) || 25}`;
          if (this.lastCpHtml !== lbl) {
            this.lastCpHtml = lbl;
            statusEl.textContent = lbl;
          }
        }
      }

      // Top-center 5v5 operative alive/down status pips (dirty-checked)
      const pipSvg = '<svg viewBox="0 0 20 20" width="14" height="14" fill="currentColor"><path d="M10 2 17 5v5.5c0 4.2-3 7.1-7 8-4-.9-7-3.8-7-8V5l7-3Z"/></svg>';
      let alphaHtml = '';
      let bravoHtml = '';
      this.entities.forEach(e => {
        const pip = `<span class="hud-unit-pip ${e.alive ? '' : 'dead'}">${pipSvg}</span>`;
        if (e.team === 'alpha') alphaHtml += pip;
        else bravoHtml += pip;
      });
      const key = alphaHtml + '|' + bravoHtml;
      if (key !== this.lastMatesHtml) {
        this.lastMatesHtml = key;
        document.getElementById('hud-alpha-icons').innerHTML = alphaHtml;
        document.getElementById('hud-bravo-icons').innerHTML = bravoHtml;
      }

      this.minimapAccum += dt;
      this.radarLosAccum += dt;
      if (this.minimapAccum >= 0.065) {
        this.minimapAccum = 0;
        const doLosScan = this.radarLosAccum >= 0.14;
        if (doLosScan) this.radarLosAccum = 0;
        this.renderMinimap(localEnt, doLosScan);
        if (!document.getElementById('hud-live-scoreboard').classList.contains('hidden')) {
          this.renderLiveScoreboard();
        }
      }
    }

    ensureMinimapBackground(size, bounds, scale, cx, cy, toX, toY) {
      if (this.minimapBgCanvas) return this.minimapBgCanvas;
      const bg = document.createElement('canvas');
      bg.width = size;
      bg.height = size;
      const bctx = bg.getContext('2d');
      bctx.fillStyle = '#070f1b';
      bctx.fillRect(0, 0, size, size);

      bctx.fillStyle = '#112238';
      const minX = (typeof bounds.minX === 'number') ? bounds.minX : -bounds.halfX;
      const maxX = (typeof bounds.maxX === 'number') ? bounds.maxX : bounds.halfX;
      const minZ = (typeof bounds.minZ === 'number') ? bounds.minZ : -bounds.halfZ;
      const maxZ = (typeof bounds.maxZ === 'number') ? bounds.maxZ : bounds.halfZ;
      const rx = toX(minX), ry = toY(minZ);
      const rw = (maxX - minX) * scale;
      const rh = (maxZ - minZ) * scale;
      bctx.fillRect(rx, ry, rw, rh);
      bctx.strokeStyle = 'rgba(72, 238, 255, 0.42)';
      bctx.lineWidth = 1.5;
      bctx.strokeRect(rx, ry, rw, rh);

      bctx.fillStyle = '#2b4f75';
      for (let i = 0; i < this.map.colliders.length; i++) {
        const b = this.map.colliders[i];
        if (b.maxY < 1.1 || (b.maxX - b.minX > bounds.halfX * 1.8 && b.maxZ - b.minZ > bounds.halfZ * 1.8)) continue;
        bctx.fillRect(toX(b.minX), toY(b.minZ), Math.max(2, (b.maxX - b.minX) * scale), Math.max(2, (b.maxZ - b.minZ) * scale));
      }

      bctx.fillStyle = 'rgba(255, 202, 88, 0.52)';
      for (let i = 0; i < this.map.ramps.length; i++) {
        const r = this.map.ramps[i];
        bctx.fillRect(toX(r.minX), toY(r.minZ), Math.max(2, (r.maxX - r.minX) * scale), Math.max(2, (r.maxZ - r.minZ) * scale));
      }
      this.minimapBgCanvas = bg;
      return bg;
    }

    renderMinimap(localEnt, doLosScan = true) {
      const ctx = this.minimapCtx;
      if (!ctx || !localEnt || !this.map) return;
      const size = 136;
      const bounds = this.map.mapBounds || { halfX: 43, halfZ: 26 };
      const pad = 8;
      const drawSize = size - pad * 2;
      const scale = drawSize / (Math.max(bounds.halfX, bounds.halfZ) * 2);
      const cx = size * 0.5, cy = size * 0.5;
      const midX = (typeof bounds.minX === 'number') ? (bounds.minX + bounds.maxX) * 0.5 : 0;
      const midZ = (typeof bounds.minZ === 'number') ? (bounds.minZ + bounds.maxZ) * 0.5 : 0;
      const toX = (wx) => cx + (wx - midX) * scale;
      const toY = (wz) => cy + (wz - midZ) * scale;

      const bg = this.ensureMinimapBackground(size, bounds, scale, cx, cy, toX, toY);
      ctx.drawImage(bg, 0, 0);

      // Control Points A / B / C markers on radar (Control Point Clash)
      if (this.mode === 'cpc' && this.map.controlPoints) {
        this.map.controlPoints.forEach(cp => {
          const px = toX(cp.x), py = toY(cp.z);
          ctx.fillStyle = cp.contested ? '#ffca58' : (cp.owner === 'alpha' ? '#48eeff' : (cp.owner === 'bravo' ? '#ff3e6e' : '#cbd5e1'));
          ctx.beginPath();
          ctx.arc(px, py, 6.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#070f1b';
          ctx.font = 'bold 8px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(cp.id, px, py + 0.5);
        });
      }

      const eyeFrom = this.tmpVec1.set(localEnt.pos.x, localEnt.pos.y + 1.5, localEnt.pos.z);

      // Entities
      this.entities.forEach((e) => {
        if (!e.alive || e.id === localEnt.id) return;
        const mx = toX(e.pos.x);
        const mz = toY(e.pos.z);
        if (e.team === localEnt.team) {
          ctx.fillStyle = '#38e8ff';
          ctx.beginPath();
          ctx.arc(mx, mz, 3, 0, Math.PI * 2);
          ctx.fill();
        } else {
          if (doLosScan) {
            e.radarLosVisible = !!(localEnt.alive && localEnt.pos.distanceTo(e.pos) < 42 &&
              this.map.hasLineOfSight(eyeFrom, this.tmpVec2.set(e.pos.x, e.pos.y + 1.35, e.pos.z)));
          }
          const visible = e.radarPingTimer > 0 || !!e.radarLosVisible;
          if (visible) {
            ctx.fillStyle = '#ff3b5c';
            ctx.beginPath();
            ctx.arc(mx, mz, 3.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      });

      // Local player marker & facing cone
      if (localEnt.alive) {
        const px = toX(localEnt.pos.x);
        const pz = toY(localEnt.pos.z);
        const fx = Math.sin(this.yaw);
        const fz = Math.cos(this.yaw);
        ctx.fillStyle = 'rgba(56, 232, 255, 0.25)';
        ctx.beginPath();
        ctx.moveTo(px, pz);
        const angle = Math.atan2(fz, fx);
        ctx.arc(px, pz, 18, angle - 0.45, angle + 0.45);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#4ade80';
        ctx.beginPath();
        ctx.arc(px, pz, 3.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    renderLiveScoreboard() {
      const localId = this.app.net.peerId || 'local';
      const rows = [];
      this.entities.forEach(e => rows.push(e));
      rows.sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
      document.getElementById('live-scoreboard-body').innerHTML = rows.map(r => `
      <tr class="${r.id === localId ? 'row-self' : ''}">
        <td style="font-weight:700;color:${r.team === 'alpha' ? 'var(--neon-cyan)' : 'var(--neon-pink)'}">${escapeHtml(r.username)}</td>
        <td><span class="team-chip ${r.team}">${r.team.toUpperCase()}</span></td>
        <td style="color:var(--text-muted);">${escapeHtml(r.weapon.name)}</td>
        <td style="font-family:var(--font-mono);font-weight:800;">${r.kills}</td>
        <td style="font-family:var(--font-mono);">${r.deaths}</td>
      </tr>
    `).join('');
    }
  }

  ns.MatchManager = MatchManager;
})();
