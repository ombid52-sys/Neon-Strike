/* LocalStorage Profile, Loadout & Settings Manager */
(() => {
  'use strict';
  const ns = (window.NeonStrike = window.NeonStrike || {});

  class StorageManager {
    constructor() {
      this.key = 'neon_strike_save_v1';
      this.data = this.load();
    }

    defaultData() {
      const randNum = Math.floor(10000 + Math.random() * 89999);
      return {
        profile: {
          username: 'Striker' + (randNum % 1000),
          playerId: 'NS-' + randNum,
          avatarId: 'av1',
          wins: 0,
          kills: 0,
          deaths: 0,
          matches: 0
        },
        loadout: {
          characterId: 'vanguard',
          weaponId: 'scar'
        },
        settings: {
          mouseSens: 1.0,
          adsSens: 0.6,
          cameraSens: 1.0,
          invertY: false,
          autoFire: true,
          controlLayout: 'auto',
          graphicsQuality: 'high',
          fov: 58,
          showFps: false,
          botDifficulty: 'tactical',
          crosshairColor: 'gold',
          showKeyHints: true,
          damageNumbers: true,
          volume: 70,
          muted: false
        }
      };
    }

    load() {
      const def = this.defaultData();
      try {
        const raw = window.localStorage.getItem(this.key);
        if (!raw) return def;
        const parsed = JSON.parse(raw);
        const mergedSett = Object.assign({}, def.settings, parsed.settings || {});
        if (parsed.settings && parsed.settings.forceTouch === true && !parsed.settings.controlLayout) {
          mergedSett.controlLayout = 'touch';
        }
        delete mergedSett.forceTouch;
        const mergedLoadout = Object.assign({}, def.loadout, parsed.loadout || {});
        if (ns.GAME_CONFIG && ns.GAME_CONFIG.CHARACTERS && !ns.GAME_CONFIG.CHARACTERS.some(c => c.id === mergedLoadout.characterId)) {
          mergedLoadout.characterId = def.loadout.characterId;
        }
        if (ns.GAME_CONFIG && ns.GAME_CONFIG.WEAPONS && !ns.GAME_CONFIG.WEAPONS.some(w => w.id === mergedLoadout.weaponId)) {
          mergedLoadout.weaponId = def.loadout.weaponId;
        }
        return {
          profile: Object.assign({}, def.profile, parsed.profile || {}),
          loadout: mergedLoadout,
          settings: mergedSett
        };
      } catch (e) {
        return def;
      }
    }

    save() {
      try {
        window.localStorage.setItem(this.key, JSON.stringify(this.data));
      } catch (e) {
        // Ignore storage quota / sandbox restriction
      }
    }
  }

  ns.StorageManager = StorageManager;
})();
