/* Game Constants, Operators, Weapons & Arena Modes */
(() => {
  'use strict';
  const ns = (window.NeonStrike = window.NeonStrike || {});

  const GAME_CONFIG = {
    MAP_SIZE: 100,
    HALF_MAP: 50,
    MAX_HUMANS: 5,
    TEAM_SIZE: 5,
    SCORE_LIMIT: 25,
    MATCH_DURATION: 300, // 5 minutes
    RESPAWN_DELAY: 3.5,
    SNAPSHOT_HZ: 20,
    INPUT_HZ: 30,
    GRAVITY: 24,
    JUMP_VEL: 9.2,
    PLAYER_RADIUS: 0.27,
    PLAYER_HEIGHT: 1.52,
    WALK_SPEED: 4.8,
    SPRINT_SPEED: 7.4,
    ADS_SPEED: 3.3,

    AVATARS: [
      { id: 'av1', name: 'Cyber Wolf', color: '#00f0ff', svg: '<svg viewBox="0 0 40 40" width="28" height="28"><polygon points="20,4 34,16 29,34 11,34 6,16" fill="none" stroke="#00f0ff" stroke-width="2.5"/><circle cx="15" cy="19" r="2.2" fill="#00f0ff"/><circle cx="25" cy="19" r="2.2" fill="#00f0ff"/><path d="M14 27 L20 30 L26 27" stroke="#fff" stroke-width="2" fill="none"/></svg>' },
      { id: 'av2', name: 'Neon Skull', color: '#ff2a6d', svg: '<svg viewBox="0 0 40 40" width="28" height="28"><circle cx="20" cy="18" r="12" fill="none" stroke="#ff2a6d" stroke-width="2.5"/><rect x="14" y="27" width="12" height="7" rx="2" fill="none" stroke="#ff2a6d" stroke-width="2"/><circle cx="15" cy="17" r="2.5" fill="#fff"/><circle cx="25" cy="17" r="2.5" fill="#fff"/></svg>' },
      { id: 'av3', name: 'Aegis Shield', color: '#ffb800', svg: '<svg viewBox="0 0 40 40" width="28" height="28"><path d="M20 4 L33 10 V21 C33 28 27 34 20 37 C13 34 7 28 7 21 V10 Z" fill="none" stroke="#ffb800" stroke-width="2.5"/><path d="M20 11 V29 M13 18 H27" stroke="#fff" stroke-width="2.2"/></svg>' },
      { id: 'av4', name: 'Pulse Bolt', color: '#00ff9d', svg: '<svg viewBox="0 0 40 40" width="28" height="28"><polygon points="22,4 9,22 19,22 17,36 31,18 21,18" fill="none" stroke="#00ff9d" stroke-width="2.4"/></svg>' },
      { id: 'av5', name: 'Void Eye', color: '#a855f7', svg: '<svg viewBox="0 0 40 40" width="28" height="28"><path d="M4 20 Q20 6 36 20 Q20 34 4 20 Z" fill="none" stroke="#a855f7" stroke-width="2.4"/><circle cx="20" cy="20" r="5" fill="#00f0ff"/></svg>' },
      { id: 'av6', name: 'Crosshair X', color: '#38bdf8', svg: '<svg viewBox="0 0 40 40" width="28" height="28"><circle cx="20" cy="20" r="12" fill="none" stroke="#38bdf8" stroke-width="2.4"/><line x1="20" y1="3" x2="20" y2="12" stroke="#fff" stroke-width="2"/><line x1="20" y1="28" x2="20" y2="37" stroke="#fff" stroke-width="2"/><line x1="3" y1="20" x2="12" y2="20" stroke="#fff" stroke-width="2"/><line x1="28" y1="20" x2="37" y2="20" stroke="#fff" stroke-width="2"/></svg>' }
    ],

    CHARACTERS: [
      {
        id: 'vanguard', name: 'Ghost', ability: 'Phantom Recon Surge',
        modelKey: 'char1', desc: 'Ghost Nightwar tactical armored operative',
        primary: 0x1b2028, pants: 0x161a21, secondary: 0x242b36, trim: 0x12151a, accent: 0x38bdf8,
        buildScale: 1.02
      },
      {
        id: 'pulse', name: 'Skyler', ability: 'Sonic Executive Edge',
        modelKey: 'char2', desc: 'Executive street tactician in tailored white suit',
        primary: 0xdbe7f0, pants: 0x1e2c3a, secondary: 0x142230, trim: 0x5c4028, accent: 0x2ee8a5,
        buildScale: 1.02
      },
      {
        id: 'kelly', name: 'Kelly', ability: 'Kinetic Dash Stride',
        modelKey: 'char3', desc: 'High-speed recon specialist with agile agility',
        primary: 0x991b1b, pants: 0x1e293b, secondary: 0x334155, trim: 0x0f172a, accent: 0xf43f5e,
        buildScale: 1.00
      },
      {
        id: 'hayato', name: 'Hayato', ability: 'Bushido Steel Focus',
        modelKey: 'char4', desc: 'Armored frontline duelist with blade mastery',
        primary: 0x1e3a8a, pants: 0x172554, secondary: 0x334155, trim: 0x0f172a, accent: 0x60a5fa,
        buildScale: 1.02
      },
      {
        id: 'brawler', name: 'Kodiak', ability: 'Ironclad Impact',
        modelKey: 'char5', desc: 'Heavy arena brawler built for close-quarters assault',
        primary: 0x451a03, pants: 0x292524, secondary: 0x57534e, trim: 0x1c1917, accent: 0xfbbf24,
        buildScale: 1.04
      }
    ],

    WEAPONS: [
      {
        id: 'scar', name: 'SCAR-L Titan', category: 'Assault Rifle',
        modelKey: 'gun_scar', muzzle: [0, 0.091, 0.585],
        damage: 24, fireRate: 9.2, magSize: 30, reloadTime: 1.8,
        spread: 0.020, adsSpread: 0.006, range: 92, pellets: 1,
        recoil: 0.017, color: 0xf59e0b, modelType: 'ar',
        gripRight: [-0.026, -0.036, 0.040], gripLeft: [-0.018, 0.042, 0.255], reloadGripLeft: [-0.012, -0.045, 0.155],
        stats: { dmg: 68, rof: 74, acc: 82, mob: 74 }
      },
      {
        id: 'ak47', name: 'AK-47 Vengeance', category: 'Assault Rifle',
        modelKey: 'gun_ak47', muzzle: [0, 0.126, 0.598],
        damage: 28, fireRate: 8.0, magSize: 30, reloadTime: 1.9,
        spread: 0.024, adsSpread: 0.008, range: 88, pellets: 1,
        recoil: 0.022, color: 0x38bdf8, modelType: 'ar',
        gripRight: [-0.022, -0.034, 0.006], gripLeft: [-0.014, 0.044, 0.295], reloadGripLeft: [-0.012, -0.055, 0.185],
        stats: { dmg: 76, rof: 66, acc: 72, mob: 70 }
      },
      {
        id: 'm4a1', name: 'M4A1 Striker', category: 'Tactical Carbine',
        modelKey: 'gun_m4a1', muzzle: [0, 0.094, 0.558],
        damage: 20, fireRate: 11.5, magSize: 35, reloadTime: 1.5,
        spread: 0.022, adsSpread: 0.008, range: 78, pellets: 1,
        recoil: 0.014, color: 0x94a3b8, modelType: 'smg',
        gripRight: [-0.020, -0.034, 0.032], gripLeft: [-0.016, 0.042, 0.265], reloadGripLeft: [-0.012, -0.050, 0.130],
        stats: { dmg: 56, rof: 90, acc: 78, mob: 88 }
      },
      {
        id: 'parafal', name: 'Parafal Cobalt', category: 'Battle Rifle',
        modelKey: 'gun_parafal', muzzle: [0, 0.034, 0.678],
        damage: 34, fireRate: 6.6, magSize: 28, reloadTime: 2.1,
        spread: 0.018, adsSpread: 0.005, range: 100, pellets: 1,
        recoil: 0.026, color: 0x3b82f6, modelType: 'ar',
        gripRight: [-0.035, -0.046, 0.004], gripLeft: [-0.032, -0.022, 0.275], reloadGripLeft: [-0.018, -0.065, 0.120],
        stats: { dmg: 82, rof: 58, acc: 86, mob: 64 }
      },
      {
        id: 'woodpecker', name: 'Woodpecker Gold', category: 'Marksman Rifle',
        modelKey: 'gun_woodpecker', muzzle: [0, 0.053, 0.664],
        damage: 46, fireRate: 3.6, magSize: 14, reloadTime: 2.0,
        spread: 0.014, adsSpread: 0.002, range: 118, pellets: 1,
        recoil: 0.036, color: 0xfacc15, modelType: 'dmr',
        gripRight: [-0.034, -0.024, -0.023], gripLeft: [-0.024, -0.010, 0.230], reloadGripLeft: [-0.014, -0.045, 0.100],
        stats: { dmg: 90, rof: 42, acc: 94, mob: 62 }
      },
      {
        id: 'awm', name: 'AWM Phantom', category: 'Sniper Rifle',
        modelKey: 'gun_awm', muzzle: [0, 0.038, 0.742],
        damage: 78, fireRate: 1.2, magSize: 6, reloadTime: 2.4,
        spread: 0.012, adsSpread: 0.001, range: 150, pellets: 1,
        recoil: 0.050, color: 0xa855f7, modelType: 'dmr',
        gripRight: [-0.040, -0.042, -0.013], gripLeft: [-0.036, -0.030, 0.250], reloadGripLeft: [-0.020, -0.055, 0.095],
        stats: { dmg: 100, rof: 22, acc: 100, mob: 52 }
      },
      {
        id: 'm1014', name: 'M1014 Inferno', category: 'Shotgun',
        modelKey: 'gun_m1014', muzzle: [0, 0.055, 0.650],
        damage: 16, fireRate: 1.65, magSize: 8, reloadTime: 2.1,
        spread: 0.068, adsSpread: 0.044, range: 44, pellets: 7,
        recoil: 0.048, color: 0xef4444, modelType: 'shotgun',
        gripRight: [-0.036, -0.024, -0.038], gripLeft: [-0.022, -0.008, 0.235], reloadGripLeft: [-0.014, -0.035, 0.085],
        stats: { dmg: 96, rof: 30, acc: 46, mob: 76 }
      }
    ],

    BOT_NAMES_ALPHA: ['ECHO-1', 'GHOST-4', 'STRIKER-7', 'VIPER-9', 'NOVA-2'],
    BOT_NAMES_BRAVO: ['REAPER-X', 'COBALT-5', 'WRAITH-8', 'KRONOS-3', 'APEX-6'],

    GAME_MODES: {
      cpc: {
        id: 'cpc',
        name: 'Control Point Clash',
        short: 'CPC',
        mapName: 'Clock Tower',
        scoreLimit: 100,
        duration: 210,
        captureRadius: 5.5,
        ruleSummary: 'Hold Control Points A, B & C across Clock Tower. First squad to 100 points wins.'
      },
      tdm: {
        id: 'tdm',
        name: 'Deathmatch',
        short: 'TDM',
        mapName: 'Bermuda Compound',
        scoreLimit: 25,
        duration: 240,
        ruleSummary: '5v5 elimination combat across Bermuda Compound. First squad to 25 kills wins.'
      }
    }
  };


  ns.GAME_CONFIG = GAME_CONFIG;
})();
