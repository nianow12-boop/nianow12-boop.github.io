// Сцена мировой карты: гексы-сектора (готовые тайлы), динамический туман на чужих
// секторах, золотые призраки свободных гексов, подписи и флаги.
(function (root) {
    "use strict";
    const Game = (root.Game = root.Game || {});
    const Geo = Game.GEO;
    const G = Game.geo;

    const FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    const FALLBACK = {
        swamp: ["#4d4a2e", "#2a2a1c"],
        forest: ["#3d5a34", "#1e2e1c"],
        desert: ["#d8ac6c", "#8c6234"],
        plain: ["#8fae5f", "#4e6b35"],
        winter: ["#dfe9f2", "#8fa6ba"],
    };

    function pathPoly(ctx, pts) {
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.closePath();
    }
    function strokePoly(ctx, pts, color, width) {
        pathPoly(ctx, pts);
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineJoin = "round";
        ctx.stroke();
    }
    function facePts(cx, cy, z) {
        return G.hexPoints(cx, cy, (Geo.W / 2) * z, Geo.HS * z);
    }
    function truncateText(ctx, text, maxW) {
        let s = String(text);
        if (ctx.measureText(s).width <= maxW) return s;
        while (s.length > 1 && ctx.measureText(s + "…").width > maxW) s = s.slice(0, -1);
        return s.trimEnd() + "…";
    }
    function drawPill(ctx, cx, cy, text, opts) {
        const o = opts || {};
        const fs = o.fs || 12;
        const padX = o.padX || 8;
        const dot = o.dot ? (fs >= 11 ? 13 : 11) : 0;
        ctx.save();
        ctx.font = "600 " + fs + "px " + FONT_FAMILY;
        const maxTextW = Math.max(24, (o.maxWidth || 150) - padX * 2 - dot);
        const label = truncateText(ctx, text, maxTextW);
        const w = Math.ceil(ctx.measureText(label).width) + padX * 2 + dot;
        const h = Math.round(fs + 11);
        const x0 = Math.round(cx - w / 2);
        const y0 = Math.round(cy - h / 2);
        G.roundRect(ctx, x0, y0, w, h, h / 2);
        ctx.fillStyle = o.bg || "rgba(5,15,24,0.84)";
        ctx.fill();
        ctx.strokeStyle = o.border || "rgba(160,210,235,0.22)";
        ctx.lineWidth = 1;
        ctx.stroke();
        let tx = x0 + padX;
        if (o.dot) {
            ctx.beginPath();
            ctx.arc(tx + 3.5, cy, 3.6, 0, Math.PI * 2);
            ctx.fillStyle = o.dot;
            ctx.fill();
            tx += dot;
        }
        ctx.fillStyle = o.color || "#eef7fb";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(label, tx, cy + 0.5);
        ctx.restore();
    }
    function drawMarketIcon(ctx, cx, cy, s, color) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.fillStyle = color;
        ctx.strokeStyle = color;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(-s * 0.98, -s * 0.12);
        ctx.lineTo(-s * 0.64, -s * 0.74);
        ctx.lineTo(s * 0.64, -s * 0.74);
        ctx.lineTo(s * 0.98, -s * 0.12);
        ctx.closePath();
        ctx.fill();
        ctx.lineWidth = Math.max(1.4, s * 0.2);
        ctx.beginPath();
        ctx.moveTo(-s * 0.78, s * 0.08);
        ctx.lineTo(-s * 0.78, s * 0.78);
        ctx.lineTo(s * 0.78, s * 0.78);
        ctx.lineTo(s * 0.78, s * 0.08);
        ctx.moveTo(-s * 0.3, s * 0.08);
        ctx.lineTo(-s * 0.3, s * 0.78);
        ctx.moveTo(s * 0.3, s * 0.08);
        ctx.lineTo(s * 0.3, s * 0.78);
        ctx.stroke();
        ctx.restore();
    }
    function drawFlagPin(ctx, cx, cy, color) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, 11, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(6,17,27,0.95)";
        ctx.fill();
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = color;
        ctx.stroke();
        ctx.strokeStyle = "#f4fbff";
        ctx.lineWidth = 1.8;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(cx - 3.2, cy + 5.8);
        ctx.lineTo(cx - 3.2, cy - 5.4);
        ctx.lineTo(cx + 4.6, cy - 2.8);
        ctx.lineTo(cx - 3.2, cy - 0.3);
        ctx.stroke();
        ctx.restore();
    }
    function isOwnSector(sector, me) {
        return !!(me && me.country && sector && sector.owner && sector.owner.id === me.country.id);
    }

    Game.createWorldScene = function (app) {
        const camera = new Game.Camera();
        let data = { sectors: [], free: [], me: null, world: {} };
        let content = { x0: -1000, y0: -1000, x1: 1000, y1: 1000 };
        let fitCam = { x: 0, y: 0, zoom: 0.1 };
        const view = { vw: 390, vh: 780 };
        const t0 = performance.now();

        camera.clampFn = (cam) => {
            const vw = view.vw;
            const vh = view.vh;
            const viewW = vw / cam.zoom;
            const viewH = vh / cam.zoom;
            const bw = content.x1 - content.x0;
            const bh = content.y1 - content.y0;
            if (viewW >= bw * 1.02) {
                cam.x = fitCam.x;
            } else {
                const m = viewW * 0.3;
                cam.x = G.clamp(cam.x, content.x0 + m, content.x1 - m);
            }
            if (viewH >= bh * 1.02) {
                cam.y = fitCam.y;
            } else {
                const m = viewH * 0.3;
                cam.y = G.clamp(cam.y, content.y0 + m, content.y1 - m);
            }
        };

        function ownSector() {
            const me = data.me;
            if (!me || !me.country) return null;
            return data.sectors.find((s) => s.kind === "sector" && s.owner && s.owner.id === me.country.id) || null;
        }

        function computeContent() {
            let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
            const add = (q, r) => {
                const c = G.worldCenter(q, r);
                if (c.x < minX) minX = c.x;
                if (c.x > maxX) maxX = c.x;
                if (c.y < minY) minY = c.y;
                if (c.y > maxY) maxY = c.y;
            };
            data.sectors.forEach((s) => add(s.q, s.r));
            data.free.forEach((f) => add(f.q, f.r));
            if (!Number.isFinite(minX)) add(0, 0);
            content = {
                x0: minX - Geo.W / 2,
                x1: maxX + Geo.W / 2,
                y0: minY - Geo.HS,
                y1: maxY + Geo.HS + 190,
            };
        }

        function computeFit() {
            const vw = view.vw;
            const vh = view.vh;
            const top = 122;
            const bottom = 132;
            const side = 22;
            const bw = Math.max(1, content.x1 - content.x0);
            const bh = Math.max(1, content.y1 - content.y0);
            let zoom = Math.min((vw - side * 2) / bw, (vh - top - bottom) / bh);
            zoom = G.clamp(zoom, 0.032, 0.2);
            const cx = (content.x0 + content.x1) / 2;
            const cy = (content.y0 + content.y1) / 2;
            const availCy = top + (vh - top - bottom) / 2;
            return { zoom, cam: { x: cx, y: cy - (availCy - vh / 2) / zoom } };
        }

        function applyBounds() {
            const f = computeFit();
            fitCam = f.cam;
            camera.setBounds(Math.max(0.028, f.zoom * 0.82), 0.5);
            return f;
        }

        function fitAll(animate) {
            const f = applyBounds();
            if (animate) camera.glideTo(f.cam.x, f.cam.y, f.zoom, 520);
            else camera.set(f.cam.x, f.cam.y, f.zoom);
        }

        function focusOn(q, r, zoom, animate) {
            const c = G.worldCenter(q, r);
            const targetY = view.vh * 0.46;
            const x = c.x;
            const y = c.y - (targetY - view.vh / 2) / zoom;
            if (animate) camera.glideTo(x, y, zoom, 520);
            else camera.set(x, y, zoom);
        }

        function setData(payload) {
            data = {
                sectors: Array.isArray(payload.sectors) ? payload.sectors : [],
                free: Array.isArray(payload.free) ? payload.free : [],
                me: payload.me || null,
                world: payload.world || {},
            };
            computeContent();
        }

        function enter(payload, opts) {
            const o = opts || {};
            setData(payload);
            const f = applyBounds();
            const own = ownSector();
            if (o.focus === "me" && own) {
                const z = G.clamp(Math.max(0.14, f.zoom), 0.14, 0.24);
                focusOn(own.q, own.r, z, !!o.animate);
            } else {
                fitAll(!!o.animate);
            }
        }

        function refreshData(payload) {
            const wasFit = Math.abs(camera.zoom - fitCam.zoom) < 0.001;
            setData(payload);
            const f = applyBounds();
            if (wasFit && !camera.tween) camera.set(f.cam.x, f.cam.y, f.zoom);
            else camera.clamp();
        }

        function resize(vw, vh) {
            const wasFit = Math.abs(camera.zoom - fitCam.zoom) < 0.001;
            const oldFit = { x: fitCam.x, y: fitCam.y, zoom: fitCam.zoom };
            view.vw = vw;
            view.vh = vh;
            const f = applyBounds();
            if (wasFit) {
                const k = f.zoom / oldFit.zoom;
                camera.set(f.cam.x, f.cam.y, f.zoom);
                void k;
            } else {
                camera.clamp();
            }
        }

        // ---------- отрисовка ----------

        function drawFallbackHex(ctx, cx, cy, z, biome) {
            const pal = FALLBACK[biome] || FALLBACK.plain;
            const pts = facePts(cx, cy, z);
            const g = ctx.createLinearGradient(0, cy - Geo.HS * z, 0, cy + Geo.HS * z);
            g.addColorStop(0, pal[0]);
            g.addColorStop(1, pal[1]);
            pathPoly(ctx, pts);
            ctx.fillStyle = g;
            ctx.fill();
        }

        function drawFreeFill(ctx, cx, cy, z, idx, t) {
            const pts = facePts(cx, cy, z);
            const pulse = 0.5 + 0.5 * Math.sin(t * 2.1 + idx * 1.37);
            const hh = Geo.HS * z;
            const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Geo.W * z * 0.5);
            g.addColorStop(0, "rgba(255,214,102," + (0.10 + 0.07 * pulse).toFixed(3) + ")");
            g.addColorStop(0.65, "rgba(255,214,102,0.035)");
            g.addColorStop(1, "rgba(255,214,102,0)");
            ctx.save();
            pathPoly(ctx, pts);
            ctx.fillStyle = g;
            ctx.fill();
            ctx.restore();
            void hh;
        }

        function drawFreeGhost(ctx, cx, cy, z, idx, t) {
            const pts = facePts(cx, cy, z);
            const pulse = 0.5 + 0.5 * Math.sin(t * 2.1 + idx * 1.37);
            const alpha = 0.58 + 0.32 * pulse;
            const lw = G.clamp(1.0 + 9 * z, 1.6, 3.2);
            ctx.save();
            strokePoly(ctx, pts, "rgba(255,214,102," + (0.10 + 0.10 * pulse).toFixed(3) + ")", lw * 2.8);
            pathPoly(ctx, pts);
            ctx.setLineDash([6 + 30 * z, 4 + 20 * z]);
            ctx.lineDashOffset = -(t * 13 + idx * 3);
            ctx.strokeStyle = "rgba(255,222,130," + alpha.toFixed(3) + ")";
            ctx.lineWidth = lw;
            ctx.stroke();
            ctx.setLineDash([]);
            // плюс-бейдж
            const r = G.clamp(Geo.W * z * 0.12, 12, 34);
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(6,17,27,0.74)";
            ctx.fill();
            ctx.strokeStyle = "rgba(255,214,102," + (0.65 + 0.3 * pulse).toFixed(3) + ")";
            ctx.lineWidth = G.clamp(1.2 + 3 * z, 1.6, 2.4);
            ctx.stroke();
            const s = r * 0.42;
            ctx.strokeStyle = "rgba(255,226,150,0.95)";
            ctx.lineWidth = G.clamp(1.6 + 4 * z, 2.0, 2.8);
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(cx - s, cy);
            ctx.lineTo(cx + s, cy);
            ctx.moveTo(cx, cy - s);
            ctx.lineTo(cx, cy + s);
            ctx.stroke();
            ctx.restore();
        }

        // Предрасчёт «затуманенной» версии мирового тайла: туман ложится на весь остров
        // (лицо + юбку) по альфе картинки, чтобы под чужим гексом не оставалось ярких краёв.
        const fogTiles = new Map(); // biome -> canvas | null

        function getFoggedTile(biome, img) {
            if (fogTiles.has(biome)) return fogTiles.get(biome);
            if (!img || typeof document === "undefined") return null;
            try {
                const w = img.naturalWidth || 768;
                const h = img.naturalHeight || 768;
                const cv = document.createElement("canvas");
                cv.width = w;
                cv.height = h;
                const c = cv.getContext("2d");
                c.drawImage(img, 0, 0, w, h);
                c.globalCompositeOperation = "source-atop";
                const k = h / 2048;
                const g = c.createLinearGradient(0, 249 * k, 0, 1792 * k);
                g.addColorStop(0, "rgba(8,20,32,0.64)");
                g.addColorStop(0.5, "rgba(12,30,46,0.76)");
                g.addColorStop(1, "rgba(7,18,29,0.86)");
                c.fillStyle = g;
                c.fillRect(0, 0, w, h);
                const blobs = [
                    [0.32, 0.30, 0.30, 0.26],
                    [0.68, 0.42, 0.34, 0.22],
                    [0.46, 0.62, 0.32, 0.20],
                    [0.66, 0.24, 0.22, 0.18],
                ];
                for (let i = 0; i < blobs.length; i += 1) {
                    const b = blobs[i];
                    const rg = c.createRadialGradient(b[0] * w, b[1] * h, 0, b[0] * w, b[1] * h, b[2] * w);
                    rg.addColorStop(0, "rgba(150,192,220," + b[3].toFixed(3) + ")");
                    rg.addColorStop(0.55, "rgba(110,150,182," + (b[3] * 0.4).toFixed(3) + ")");
                    rg.addColorStop(1, "rgba(90,130,160,0)");
                    c.fillStyle = rg;
                    c.fillRect(0, 0, w, h);
                }
                c.globalCompositeOperation = "source-over";
                fogTiles.set(biome, cv);
                return cv;
            } catch (err) {
                fogTiles.set(biome, null);
                return null;
            }
        }

        function drawForeignFog(ctx, tile, cxs, cys, z, t) {
            const pts = facePts(cxs, cys, z);
            const hw = (Geo.W / 2) * z;
            const hh = Geo.HS * z;
            const localT = t + ((Math.abs(tile.q * 7 + tile.r * 13)) % 17) * 0.37;
            ctx.save();
            pathPoly(ctx, pts);
            ctx.clip();
            const g = ctx.createLinearGradient(0, cys - hh, 0, cys + hh);
            g.addColorStop(0, "rgba(8,20,32,0.16)");
            g.addColorStop(0.55, "rgba(12,30,46,0.28)");
            g.addColorStop(1, "rgba(7,18,29,0.38)");
            ctx.fillStyle = g;
            ctx.fillRect(cxs - hw - 2, cys - hh - 2, hw * 2 + 4, hh * 2 + 4);
            const blobs = [
                { ox: -0.22, oy: -0.20, r: 0.40, a: 0.15, ph: 0.2, sp: 0.55 },
                { ox: 0.22, oy: 0.12, r: 0.46, a: 0.13, ph: 1.9, sp: 0.42 },
                { ox: -0.08, oy: 0.34, r: 0.38, a: 0.12, ph: 3.3, sp: 0.36 },
                { ox: 0.26, oy: -0.30, r: 0.30, a: 0.10, ph: 4.7, sp: 0.5 },
            ];
            for (let i = 0; i < blobs.length; i += 1) {
                const b = blobs[i];
                const bx = cxs + (b.ox + 0.10 * Math.sin(localT * b.sp + b.ph)) * hw * 2;
                const by = cys + (b.oy + 0.09 * Math.cos(localT * b.sp * 0.8 + b.ph)) * hh * 2;
                const rad = b.r * hw * 2;
                const rg = ctx.createRadialGradient(bx, by, 0, bx, by, rad);
                rg.addColorStop(0, "rgba(154,196,222," + b.a + ")");
                rg.addColorStop(0.5, "rgba(112,152,184," + (b.a * 0.45).toFixed(3) + ")");
                rg.addColorStop(1, "rgba(90,130,160,0)");
                ctx.fillStyle = rg;
                ctx.fillRect(cxs - hw - 2, cys - hh - 2, hw * 2 + 4, hh * 2 + 4);
            }
            ctx.restore();
        }

        function drawHeartEmblem(ctx, cx, cy, r) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(7,18,28,0.88)";
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = "rgba(255,214,102,0.95)";
            ctx.stroke();
            drawMarketIcon(ctx, cx, cy + r * 0.04, r * 0.56, "#ffd76a");
            ctx.restore();
        }

        function render(ctx, vw, vh, now) {
            view.vw = vw;
            view.vh = vh;
            camera.update(now);
            ctx.clearRect(0, 0, vw, vh);
            const cam = camera;
            const z = cam.zoom;
            const sx = (wx) => (wx - cam.x) * z + vw / 2;
            const sy = (wy) => (wy - cam.y) * z + vh / 2;
            const t = (now - t0) / 1000;

            // 1. Заливка свободных гексов (под тайлами)
            for (let i = 0; i < data.free.length; i += 1) {
                const f = data.free[i];
                const c = G.worldCenter(f.q, f.r);
                const cxs = sx(c.x);
                const cys = sy(c.y);
                const m = Geo.W * z * 0.7;
                if (cxs < -m || cxs > vw + m || cys < -m || cys > vh + m) continue;
                drawFreeFill(ctx, cxs, cys, z, i, t);
            }

            // 2. Тайлы (алгоритм художника: ряды сверху вниз, внутри ряда слева направо)
            const tiles = data.sectors.map((s) => ({
                ref: s,
                kind: s.kind === "heart" ? "heart" : "sector",
                q: s.q,
                r: s.r,
                biome: s.kind === "heart" ? "plain" : s.biome,
                sx: 0,
                sy: 0,
            }));
            tiles.sort((a, b) => a.r - b.r || a.q - b.q);
            const drawn = [];
            const size = Geo.CANVAS * z;
            for (let i = 0; i < tiles.length; i += 1) {
                const tile = tiles[i];
                const c = G.worldCenter(tile.q, tile.r);
                const cxs = sx(c.x);
                const cys = sy(c.y);
                const mx = Geo.W * z * 0.78 + 20;
                const my = Geo.W * z * 0.86 + 30;
                if (cxs < -mx || cxs > vw + mx || cys < -my || cys > vh + my) continue;
                const img = Game.Assets.world(tile.biome);
                if (img) {
                    const foreign = tile.kind === "sector" && tile.ref.owner && !isOwnSector(tile.ref, data.me);
                    const src = foreign ? (getFoggedTile(tile.biome, img) || img) : img;
                    ctx.drawImage(src, cxs - Geo.CX * z, cys - Geo.CY * z, size, size);
                } else {
                    drawFallbackHex(ctx, cxs, cys, z, tile.biome);
                }
                tile.sx = cxs;
                tile.sy = cys;
                drawn.push(tile);
            }

            // 3. Туман на чужих секторах + рамки
            const ownVisible = data.me && data.me.country;
            for (let i = 0; i < drawn.length; i += 1) {
                const tile = drawn[i];
                const pts = facePts(tile.sx, tile.sy, z);
                if (tile.kind === "heart") {
                    strokePoly(ctx, pts, "rgba(255,214,102,0.22)", 7);
                    strokePoly(ctx, pts, "rgba(255,214,102,0.88)", 2.1);
                    continue;
                }
                const owner = tile.ref.owner;
                if (isOwnSector(tile.ref, data.me)) {
                    strokePoly(ctx, pts, G.hexToRgba(owner.color, 0.26), 7);
                    strokePoly(ctx, pts, G.hexToRgba(owner.color, 0.96), 2.3);
                } else if (owner) {
                    drawForeignFog(ctx, tile, tile.sx, tile.sy, z, t);
                    strokePoly(ctx, pts, G.hexToRgba(owner.color, 0.62), 2);
                }
            }
            void ownVisible;

            // 4. Призраки свободных гексов поверх тайлов
            for (let i = 0; i < data.free.length; i += 1) {
                const f = data.free[i];
                const c = G.worldCenter(f.q, f.r);
                const cxs = sx(c.x);
                const cys = sy(c.y);
                const m = Geo.W * z * 0.7;
                if (cxs < -m || cxs > vw + m || cys < -m || cys > vh + m) continue;
                drawFreeGhost(ctx, cxs, cys, z, i, t);
            }

            // 5. Эмблемы, флаги и подписи
            const showLabels = z >= 0.04;
            const fs = Math.round(G.clamp(12 * (z / 0.075), 9, 12.5) * 10) / 10;
            const maxLabelW = Math.min(176, Math.max(70, Geo.W * z * 0.94));
            for (let i = 0; i < drawn.length; i += 1) {
                const tile = drawn[i];
                const hh = Geo.HS * z;
                if (tile.kind === "heart") {
                    const r = G.clamp(55 * z, 14, 21);
                    const ey = tile.sy - hh * 0.16;
                    drawHeartEmblem(ctx, tile.sx, ey, r);
                    if (showLabels) {
                        drawPill(ctx, tile.sx, tile.sy + hh * 0.5, "Сердце мира", {
                            fs,
                            color: "#ffe7a6",
                            border: "rgba(255,214,102,0.45)",
                            bg: "rgba(8,20,30,0.86)",
                            maxWidth: Math.min(176, Math.max(88, Geo.W * z * 0.94)),
                        });
                    }
                    continue;
                }
                const owner = tile.ref.owner;
                if (!owner) continue;
                if (isOwnSector(tile.ref, data.me)) {
                    drawFlagPin(ctx, tile.sx, tile.sy - hh + 1, owner.color);
                    if (showLabels) {
                        drawPill(ctx, tile.sx, tile.sy + hh * 0.5, owner.name, {
                            fs,
                            dot: owner.color,
                            border: G.hexToRgba(owner.color, 0.62),
                            bg: "rgba(6,17,27,0.9)",
                            color: "#ffffff",
                            maxWidth: maxLabelW,
                        });
                    }
                } else if (showLabels) {
                    drawPill(ctx, tile.sx, tile.sy + hh * 0.5, owner.name, {
                        fs,
                        dot: owner.color,
                        border: G.hexToRgba(owner.color, 0.34),
                        bg: "rgba(5,15,24,0.86)",
                        color: "#dceaf2",
                        maxWidth: maxLabelW,
                    });
                }
            }
        }

        function hit(sx0, sy0) {
            const w = camera.screenToWorld(sx0, sy0, view.vw, view.vh);
            for (let i = 0; i < data.sectors.length; i += 1) {
                const s = data.sectors[i];
                const c = G.worldCenter(s.q, s.r);
                if (G.pointInWorldHex(w.x, w.y, c.x, c.y)) {
                    return s.kind === "heart"
                        ? { type: "heart", sector: s }
                        : { type: "sector", sector: s };
                }
            }
            for (let i = 0; i < data.free.length; i += 1) {
                const f = data.free[i];
                const c = G.worldCenter(f.q, f.r);
                if (G.pointInWorldHex(w.x, w.y, c.x, c.y)) {
                    return { type: "free", q: f.q, r: f.r };
                }
            }
            return null;
        }

        function onTap(sx0, sy0) {
            const h = hit(sx0, sy0);
            if (h && app && typeof app.onWorldTap === "function") app.onWorldTap(h);
        }

        function home() {
            const own = ownSector();
            const f = applyBounds();
            if (own) {
                const z = G.clamp(Math.max(0.14, f.zoom), 0.14, 0.24);
                focusOn(own.q, own.r, z, true);
            } else {
                fitAll(true);
            }
        }

        function zoomBy(factor) {
            camera.zoomAt(view.vw / 2, view.vh / 2, factor, view.vw, view.vh);
        }

        return {
            camera,
            enter,
            refreshData,
            resize,
            render,
            onTap,
            home,
            zoomBy,
        };
    };
})(typeof window !== "undefined" ? window : globalThis);
