/* Procedural Canvas PBR Textures, Camo & Relief Bump Maps */
(() => {
  'use strict';
  const ns = (window.NeonStrike = window.NeonStrike || {});

  class TextureFactory {
    constructor() {
      this.cache = {};
    }

    makeCanvas(w, h, drawFn, repeatX = 1, repeatY = 1) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      drawFn(ctx, w, h);
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      tex.anisotropy = 4;
      return tex;
    }

    get(name, repeatX = 1, repeatY = 1) {
      const key = `${name}_${repeatX}_${repeatY}`;
      if (this.cache[key]) return this.cache[key];
      let tex;

      if (name === 'concrete') {
        tex = this.makeCanvas(128, 128, (ctx, w, h) => {
          ctx.fillStyle = '#8d99ae';
          ctx.fillRect(0, 0, w, h);
          for (let i = 0; i < 240; i++) {
            ctx.fillStyle = i % 2 === 0 ? '#7c879b' : '#a2aec2';
            ctx.fillRect(Math.random() * w, Math.random() * h, 3 + Math.random() * 4, 3 + Math.random() * 4);
          }
          ctx.strokeStyle = 'rgba(40,48,58,0.28)';
          ctx.lineWidth = 2;
          ctx.strokeRect(1, 1, w - 2, h - 2);
        }, repeatX, repeatY);
      } else if (name.startsWith('container_')) {
        const colors = {
          container_blue: ['#1d4e89', '#163b69'],
          container_amber: ['#b45309', '#8a3d06']
        };
        const [c1, c2] = colors[name] || ['#334155', '#1e293b'];
        tex = this.makeCanvas(256, 256, (ctx, w, h) => {
          ctx.fillStyle = c1;
          ctx.fillRect(0, 0, w, h);
          for (let x = 0; x < w; x += 16) {
            ctx.fillStyle = c2;
            ctx.fillRect(x, 0, 7, h);
            ctx.fillStyle = 'rgba(255,255,255,0.08)';
            ctx.fillRect(x + 7, 0, 2, h);
          }
          ctx.strokeStyle = 'rgba(0,0,0,0.35)';
          ctx.lineWidth = 6;
          ctx.strokeRect(3, 3, w - 6, h - 6);
        }, repeatX, repeatY);
      } else if (name === 'weapon_steel') {
          // Brushed parkerized titanium-gunmetal with CNC receiver flutes, machined rails & subtle edge wear
          tex = this.makeCanvas(512, 512, (ctx, w, h) => {
            const g = ctx.createLinearGradient(0, 0, 0, h);
            g.addColorStop(0.0, '#d2dce8');
            g.addColorStop(0.35, '#8e9bad');
            g.addColorStop(0.72, '#626e80');
            g.addColorStop(1.0, '#444e5c');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);
            for (let y = 0; y < h; y += 3) {
              ctx.fillStyle = (y % 6 === 0) ? 'rgba(255,255,255,0.07)' : 'rgba(8,12,18,0.09)';
              ctx.fillRect(0, y, w, 1.5);
            }
            for (let i = 0; i < 650; i++) {
              ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
              ctx.fillRect((i * 79) % w, (i * 131) % h, 14, 1.5);
            }
            // CNC Picatinny grooves + receiver vent flutes
            ctx.fillStyle = 'rgba(10, 14, 20, 0.42)';
            for (let x = 0; x < w; x += 22) {
              ctx.fillRect(x, 0, 9, 44);
              ctx.fillRect(x, h - 38, 12, 20);
            }
            ctx.strokeStyle = 'rgba(220, 232, 245, 0.22)';
            ctx.lineWidth = 2;
            ctx.strokeRect(18, 92, w - 36, h - 184);
          }, repeatX, repeatY);
        } else if (name === 'weapon_polymer') {
          // Diamond-stippled tactical polymer & handguard texture
          tex = this.makeCanvas(256, 256, (ctx, w, h) => {
            ctx.fillStyle = '#38414e';
            ctx.fillRect(0, 0, w, h);
            for (let y = 0; y < h; y += 8) {
              for (let x = 0; x < w; x += 8) {
                ctx.fillStyle = ((x + y) % 16 === 0) ? '#222832' : '#4a5566';
                ctx.fillRect(x, y, 4, 4);
              }
            }
          }, repeatX, repeatY);
        } else if (name === 'weapon_bump') {
          // High-relief machined metal & rail rib bump map
          tex = this.makeCanvas(256, 256, (ctx, w, h) => {
            ctx.fillStyle = '#808080';
            ctx.fillRect(0, 0, w, h);
            for (let x = 0; x < w; x += 16) {
              ctx.fillStyle = '#404040';
              ctx.fillRect(x, 0, 6, h);
              ctx.fillStyle = '#c4c4c4';
              ctx.fillRect(x + 7, 0, 2, h);
            }
          }, repeatX, repeatY);
        } else if (name === 'weapon_ammo') {
          // Linked metallic brass casing & copper jacket stripes for LMG belt feed
          tex = this.makeCanvas(128, 128, (ctx, w, h) => {
            ctx.fillStyle = '#d4a64a';
            ctx.fillRect(0, 0, w, h);
            for (let x = 0; x < w; x += 16) {
              ctx.fillStyle = '#2a3038';
              ctx.fillRect(x, 0, 5, h);
              ctx.fillStyle = '#b85c28';
              ctx.fillRect(x + 6, 0, 10, 38);
            }
          }, repeatX, repeatY);
        } else if (name === 'deck_plating') {
          // Crisp modular sci-fi deck panels with recessed seam bolts & directional grime
          tex = this.makeCanvas(512, 512, (ctx, w, h) => {
            ctx.fillStyle = '#535d6a';
            ctx.fillRect(0, 0, w, h);
            for (let i = 0; i < 1200; i++) {
              ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(10,14,20,0.055)';
              ctx.fillRect((i * 89) % w, (i * 151) % h, 5, 3);
            }
            const step = 128;
            ctx.strokeStyle = '#232a33';
            ctx.lineWidth = 4;
            for (let y = 0; y < h; y += step) {
              for (let x = 0; x < w; x += step) {
                ctx.strokeRect(x + 2, y + 2, step - 4, step - 4);
                ctx.strokeStyle = 'rgba(220,235,248,0.22)';
                ctx.lineWidth = 1.5;
                ctx.strokeRect(x + 8, y + 8, step - 16, step - 16);
                ctx.strokeStyle = '#232a33';
                ctx.lineWidth = 4;
                ctx.fillStyle = '#2c3540';
                [[x + 12, y + 12], [x + step - 12, y + 12], [x + 12, y + step - 12], [x + step - 12, y + step - 12]].forEach(([rx, ry]) => {
                  ctx.beginPath(); ctx.arc(rx, ry, 3, 0, Math.PI * 2); ctx.fill();
                });
              }
            }
          }, repeatX, repeatY);
        } else if (name === 'deck_light') {
          // Bright crisp titanium courtyard tiles with glowing yellow-white guide seams (Image 2 & 3 center)
          tex = this.makeCanvas(512, 512, (ctx, w, h) => {
            ctx.fillStyle = '#cfd8e3';
            ctx.fillRect(0, 0, w, h);
            for (let i = 0; i < 900; i++) {
              ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(60,75,92,0.06)';
              ctx.fillRect((i * 73) % w, (i * 137) % h, 4, 4);
            }
            const step = 128;
            for (let y = 0; y < h; y += step) {
              for (let x = 0; x < w; x += step) {
                ctx.strokeStyle = '#6f7d8f';
                ctx.lineWidth = 3;
                ctx.strokeRect(x + 2, y + 2, step - 4, step - 4);
                ctx.strokeStyle = 'rgba(245,188,46,0.38)';
                ctx.lineWidth = 2;
                ctx.strokeRect(x + 10, y + 10, step - 20, step - 20);
              }
            }
          }, repeatX, repeatY);
        } else if (name === 'hazard_yellow') {
          // Vivid amber-gold tactical lane & ramp deck with black diagonal safety chevrons (Image 1 & 2)
          tex = this.makeCanvas(512, 512, (ctx, w, h) => {
            ctx.fillStyle = '#d49a1a';
            ctx.fillRect(0, 0, w, h);
            for (let i = 0; i < 800; i++) {
              ctx.fillStyle = i % 2 === 0 ? 'rgba(255,235,165,0.10)' : 'rgba(65,40,8,0.10)';
              ctx.fillRect((i * 97) % w, (i * 61) % h, 4, 4);
            }
            ctx.fillStyle = '#1d222a';
            ctx.fillRect(0, 0, w, 46);
            ctx.fillRect(0, h - 46, w, 46);
            ctx.fillStyle = '#eab308';
            for (let x = -48; x < w + 48; x += 36) {
              ctx.beginPath();
              ctx.moveTo(x, 0); ctx.lineTo(x + 18, 0); ctx.lineTo(x + 42, 46); ctx.lineTo(x + 24, 46);
              ctx.fill();
              ctx.beginPath();
              ctx.moveTo(x, h - 46); ctx.lineTo(x + 18, h - 46); ctx.lineTo(x + 42, h); ctx.lineTo(x + 24, h);
              ctx.fill();
            }
          }, repeatX, repeatY);
        } else if (name === 'wall_triangle') {
          // Iconic warm amber-gold embossed triangle-ribbed tactical blast barrier (Image 3)
          tex = this.makeCanvas(256, 256, (ctx, w, h) => {
            ctx.fillStyle = '#c89226';
            ctx.fillRect(0, 0, w, h);
            const sz = 64;
            for (let y = 0; y < h; y += sz) {
              for (let x = 0; x < w; x += sz) {
                ctx.fillStyle = '#dca432';
                ctx.beginPath();
                ctx.moveTo(x, y); ctx.lineTo(x + sz, y); ctx.lineTo(x + sz * 0.5, y + sz * 0.5);
                ctx.closePath(); ctx.fill();
                ctx.fillStyle = '#9f7018';
                ctx.beginPath();
                ctx.moveTo(x, y + sz); ctx.lineTo(x + sz, y + sz); ctx.lineTo(x + sz * 0.5, y + sz * 0.5);
                ctx.closePath(); ctx.fill();
                ctx.strokeStyle = 'rgba(42, 30, 10, 0.45)';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(x, y); ctx.lineTo(x + sz, y + sz);
                ctx.moveTo(x + sz, y); ctx.lineTo(x, y + sz);
                ctx.strokeRect(x, y, sz, sz);
                ctx.stroke();
              }
            }
          }, repeatX, repeatY);
        } else if (name === 'wall_cyan_tech') {
          // Saturated teal-cyan armored bulkhead & triangular blast doorway (Image 3)
          tex = this.makeCanvas(256, 256, (ctx, w, h) => {
            ctx.fillStyle = '#1c7c9e';
            ctx.fillRect(0, 0, w, h);
            const sz = 64;
            for (let y = 0; y < h; y += sz) {
              for (let x = 0; x < w; x += sz) {
                ctx.fillStyle = '#2596be';
                ctx.beginPath();
                ctx.moveTo(x, y); ctx.lineTo(x + sz, y); ctx.lineTo(x + sz * 0.5, y + sz * 0.5);
                ctx.closePath(); ctx.fill();
                ctx.strokeStyle = 'rgba(10, 38, 56, 0.55)';
                ctx.lineWidth = 2.5;
                ctx.strokeRect(x, y, sz, sz);
                ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + sz, y + sz); ctx.moveTo(x + sz, y); ctx.lineTo(x, y + sz); ctx.stroke();
              }
            }
          }, repeatX, repeatY);
        } else if (name === 'wall_mech_panel') {
          // Crisp bright architectural titanium armor wall with yellow lower skirt & dark seam lines (Image 2 & 3)
          tex = this.makeCanvas(256, 256, (ctx, w, h) => {
            ctx.fillStyle = '#dce3ec';
            ctx.fillRect(0, 0, w, h);
            ctx.fillStyle = '#384352';
            ctx.fillRect(0, 0, w, 24);
            ctx.fillStyle = '#d49a1a';
            ctx.fillRect(0, h - 42, w, 42);
            ctx.strokeStyle = '#647284';
            ctx.lineWidth = 3;
            for (let x = 0; x <= w; x += 64) {
              ctx.beginPath(); ctx.moveTo(x, 24); ctx.lineTo(x, h - 42); ctx.stroke();
            }
            ctx.beginPath(); ctx.moveTo(0, h * 0.45); ctx.lineTo(w, h * 0.45); ctx.stroke();
          }, repeatX, repeatY);
        } else if (name === 'hull_red') {
          // Vivid Skycarrier armored scarlet plating with steel panel ribs & rivets (Image 1)
          tex = this.makeCanvas(256, 256, (ctx, w, h) => {
            ctx.fillStyle = '#c83434';
            ctx.fillRect(0, 0, w, h);
            ctx.fillStyle = '#a42222';
            ctx.fillRect(0, h - 36, w, 36);
            for (let i = 0; i < 420; i++) {
              ctx.fillStyle = i % 2 === 0 ? 'rgba(255,210,200,0.08)' : 'rgba(40,6,6,0.12)';
              ctx.fillRect((i * 71) % w, (i * 113) % h, 5, 2);
            }
            ctx.strokeStyle = 'rgba(38, 10, 12, 0.55)';
            ctx.lineWidth = 3;
            for (let x = 0; x < w; x += 128) {
              for (let y = 0; y < h; y += 128) {
                ctx.strokeRect(x + 2, y + 2, 124, 124);
              }
            }
          }, repeatX, repeatY);
        } else if (name === 'grass_lush') {
          // Deep saturated realistic meadow grass with multi-tone blades & organic soil texture
          tex = this.makeCanvas(512, 512, (ctx, w, h) => {
            ctx.fillStyle = '#3d6b24';
            ctx.fillRect(0, 0, w, h);
            for (let i = 0; i < 4800; i++) {
              const x = (i * 79) % w;
              const y = ((i * 139) + (i % 11) * 17) % h;
              ctx.fillStyle = i % 5 === 0 ? '#5a9433' : (i % 3 === 0 ? '#2b4f18' : '#4a8029');
              ctx.fillRect(x, y, 2, 5 + (i % 5));
            }
            for (let i = 0; i < 320; i++) {
              ctx.fillStyle = 'rgba(72, 56, 30, 0.24)';
              ctx.fillRect((i * 107) % w, (i * 61) % h, 5, 4);
            }
          }, repeatX, repeatY);
        } else if (name === 'foliage_leaf') {
          // Layered deep forest leaf texture for realistic trees & dense bushes
          tex = this.makeCanvas(256, 256, (ctx, w, h) => {
            ctx.fillStyle = '#2d6624';
            ctx.fillRect(0, 0, w, h);
            for (let i = 0; i < 900; i++) {
              const lx = (i * 83) % w;
              const ly = (i * 149) % h;
              ctx.fillStyle = i % 3 === 0 ? '#428732' : (i % 2 === 0 ? '#1f4b18' : '#357428');
              ctx.beginPath();
              ctx.ellipse(lx, ly, 6, 3.5, (i % 6) * 0.5, 0, Math.PI * 2);
              ctx.fill();
            }
          }, repeatX, repeatY);
        } else if (name === 'bark_realistic') {
          // Furrowed dark hardwood bark with organic knots
          tex = this.makeCanvas(256, 256, (ctx, w, h) => {
            ctx.fillStyle = '#4a3524';
            ctx.fillRect(0, 0, w, h);
            for (let x = 0; x < w; x += 6) {
              ctx.fillStyle = (x % 12 === 0) ? '#2f2014' : '#5e442f';
              ctx.fillRect(x, 0, 3, h);
            }
            for (let i = 0; i < 240; i++) {
              ctx.fillStyle = 'rgba(20, 12, 6, 0.35)';
              ctx.fillRect((i * 53) % w, (i * 97) % h, 3, 18);
            }
          }, repeatX, repeatY);
        } else if (name === 'arena_bump') {
          // Crisp geometric panel bevel bump map for hardened arena walls & floors
          tex = this.makeCanvas(256, 256, (ctx, w, h) => {
            ctx.fillStyle = '#808080';
            ctx.fillRect(0, 0, w, h);
            ctx.strokeStyle = '#383838';
            ctx.lineWidth = 4;
            for (let y = 0; y < h; y += 64) {
              for (let x = 0; x < w; x += 64) {
                ctx.strokeRect(x + 2, y + 2, 60, 60);
              }
            }
          }, repeatX, repeatY);
        } else {
          // Tactical hex armor
          tex = this.makeCanvas(128, 128, (ctx, w, h) => {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
            ctx.strokeStyle = 'rgba(0,0,0,0.14)';
            ctx.lineWidth = 1.5;
            for (let y = 0; y < h; y += 16) {
              for (let x = 0; x < w; x += 16) {
                ctx.strokeRect(x + (y % 32 ? 8 : 0), y, 14, 14);
              }
            }
          }, repeatX, repeatY);
        }

        this.cache[key] = tex;
        return tex;
      }
    }

  ns.TextureFactory = TextureFactory;
})();
