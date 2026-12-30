// Сцена сектора: большой тайл биома, 19 участков (сетка кодом), лёгкая дымка 35%
// на закрытых участках, золотой бейдж столицы, номера участков.
(function (root) {
    "use strict";
    const Game = (root.Game = root.Game || {});
    const Geo = Game.GEO;
    const G = Game.geo;

    const FACE_FONT = '700 %spx system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    const FALLBACK = {
        swamp: ["#57522f", "#26251a"],
        forest: ["#44613a", "#1c2b19"],
        desert: ["#dcb170", "#8a6033"],
        plain: ["#94b263", "#4d6936"],
        winter: ["#e3edf5", "#8ea5ba"],
    };

    function pathPoly(ctx, pts) {
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.closePath();
    }

    function isDefaultOpen(openPlots) {
        if (!Array.isArray(openPlots) || openPlots.length !== Game.START_OPEN_PLOTS.length) return false;
        for (let i = 0; i < Game.START_OPEN_PLOTS.length; i += 1) {
            if (openPlots.indexOf(Game.START_OPEN_PLOTS[i]) === -1) return false;
        }
        return true;
    }

    Game.createSectorScene = function (app) {
        const camera = new Game.Camera();
        let sector = null;
        let country = null;
        let selectedPlot = null;
        let catalog = {}; // каталог зданий из мира (цвета, иконки)
        let clock = function () { return Date.now(); };
        let fitCam = { x: 1024, y: 1020, zoom: 0.22 };
        const view = { vw: 390, vh: 780 };
        const t0 = performance.now();

        function computeFit() {
            const vw = view.vw;
            const vh = view.vh;
            const top = 122;
            const bottom = 96;
            const availW = Math.max(200, vw - 24);
            const availH = Math.max(220, vh - top - bottom);
            const b = Geo.SECTOR_BBOX;
            const bw = b.x1 - b.x0;
            const bh = b.y1 - b.y0;
            let zoom = Math.min(availW / bw, availH / bh);
            zoom = G.clamp(zoom, 0.12, 0.62);
            const cx = (b.x0 + b.x1) / 2;
            const cy = (b.y0 + b.y1) / 2;
            const availCy = top + availH / 2;
            return { zoom, cam: { x: cx, y: cy - (availCy - vh / 2) / zoom } };
        }

        camera.clampFn = (cam) => {
            const vw = view.vw;
            const vh = view.vh;
            const viewW = vw / cam.zoom;
            const viewH = vh / cam.zoom;
            const b = Geo.SECTOR_BBOX;
            const bw = b.x1 - b.x0;
            const bh = b.y1 - b.y0;
            if (viewW >= bw * 1.02) {
                cam.x = fitCam.x;
            } else {
                const m = viewW * 0.28;
                cam.x = G.clamp(cam.x, b.x0 + m, b.x1 - m);
            }
            if (viewH >= bh * 1.02) {
                cam.y = fitCam.y;
            } else {
                const m = viewH * 0.28;
                cam.y = G.clamp(cam.y, b.y0 + m, b.y1 - m);
            }
        };

        function applyBounds() {
            const f = computeFit();
            fitCam = f.cam;
            camera.setBounds(f.zoom * 0.84, Math.min(0.92, f.zoom * 3.4));
            return f;
        }

        function setData(sectorData, countryData, catalogData) {
            sector = sectorData;
            country = countryData || null;
            if (catalogData) catalog = catalogData;
        }

        function enter(sectorData, countryData, vp) {
            sector = sectorData;
            country = countryData || null;
            selectedPlot = null;
            if (vp) {
                view.vw = vp.vw;
                view.vh = vp.vh;
                if (vp.buildings) catalog = vp.buildings;
            }
            const f = applyBounds();
            camera.set(f.cam.x, f.cam.y, f.zoom);
        }

        function setClock(fn) {
            if (typeof fn === "function") clock = fn;
        }

        function resize(vw, vh) {
            const wasFit = Math.abs(camera.zoom - fitCam.zoom) < 0.001;
            const old = Object.assign({}, fitCam);
            view.vw = vw;
            view.vh = vh;
            const f = applyBounds();
            if (wasFit) camera.set(f.cam.x, f.cam.y, f.zoom);
            else camera.clamp();
            void old;
        }

        function home() {
            const f = applyBounds();
            camera.glideTo(f.cam.x, f.cam.y, f.zoom, 420);
        }

        function zoomBy(factor) {
            camera.zoomAt(view.vw / 2, view.vh / 2, factor, view.vw, view.vh);
        }

        function setSelected(num) {
            selectedPlot = num == null ? null : num;
        }

        // ---------- отрисовка ----------

        function drawFallbackTile(ctx, tx, ty, size, biome) {
            const pal = FALLBACK[biome] || FALLBACK.plain;
            const k = size / Geo.CANVAS;
            const pts = G.hexPoints(tx + Geo.CX * k, ty + Geo.CY * k, (Geo.W / 2) * k, Geo.HS * k);
            const g = ctx.createLinearGradient(0, ty + 200 * k, 0, ty + 1800 * k);
            g.addColorStop(0, pal[0]);
            g.addColorStop(1, pal[1]);
            pathPoly(ctx, pts);
            ctx.fillStyle = g;
            ctx.fill();
            const b = Game.BIOME_BY_KEY[biome];
            ctx.save();
            ctx.fillStyle = "rgba(8,20,30,0.72)";
            ctx.font = "700 " + Math.round(G.clamp(28 * k, 14, 26)) + "px system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(b ? b.name : biome, tx + Geo.CX * k, ty + Geo.CY * k);
            ctx.restore();
        }

        function drawFog(ctx, tx, ty, size, z, sx, sy) {
            const open = sector.open_plots || [];
            const plots = G.plots();
            const locked = plots.filter((p) => open.indexOf(p.num) === -1);
            if (!locked.length) return;

            const fogImg = isDefaultOpen(open) ? Game.Assets.fog() : null;
            if (fogImg) {
                ctx.drawImage(fogImg, 0, 0, 1024, 1024, tx, ty, size, size);
                return;
            }
            // Динамический туман (если набор открытых участков не стартовый):
            // мягкая дымка на каждом закрытом участке, клип по лицу гекса.
            const face = G.hexPoints(sx(Geo.CX), sy(Geo.CY), (Geo.W / 2) * z, Geo.HS * z);
            ctx.save();
            pathPoly(ctx, face);
            ctx.clip();
            const r = Game.SP * z * 1.75;
            for (let i = 0; i < locked.length; i += 1) {
                const px = sx(locked[i].x);
                const py = sy(locked[i].y);
                const g = ctx.createRadialGradient(px, py, 0, px, py, r);
                g.addColorStop(0, "rgba(24,48,68,0.5)");
                g.addColorStop(0.6, "rgba(30,60,84,0.38)");
                g.addColorStop(0.86, "rgba(36,70,94,0.14)");
                g.addColorStop(1, "rgba(38,74,98,0)");
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.arc(px, py, r, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        }

        function drawCrownBadge(ctx, bx, by, R) {
            const glow = ctx.createRadialGradient(bx, by, R * 0.5, bx, by, R * 2.1);
            glow.addColorStop(0, "rgba(255,214,102,0.24)");
            glow.addColorStop(1, "rgba(255,214,102,0)");
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(bx, by, R * 2.1, 0, Math.PI * 2);
            ctx.fill();

            ctx.beginPath();
            ctx.arc(bx, by, R, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(9,21,32,0.9)";
            ctx.fill();
            ctx.lineWidth = Math.max(1.8, R * 0.11);
            ctx.strokeStyle = "#ffd65a";
            ctx.stroke();

            const k = (R / 58) * 0.86;
            const raw = [[-46, 26], [-51, -13], [-25, 5], [0, -31], [25, 5], [51, -13], [46, 26]];
            ctx.beginPath();
            raw.forEach((pt, i) => {
                const px = bx + pt[0] * k;
                const py = by + pt[1] * k;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            });
            ctx.closePath();
            ctx.fillStyle = "#ffd048";
            ctx.fill();
            ctx.lineJoin = "round";
            ctx.lineWidth = Math.max(1.1, R * 0.075);
            ctx.strokeStyle = "rgba(62,42,10,0.95)";
            ctx.stroke();
        }

        function fmtRemain(ms) {
            const total = Math.max(0, Math.ceil(ms / 1000));
            const m = Math.floor(total / 60);
            const s = total % 60;
            return m + ":" + (s < 10 ? "0" : "") + s;
        }

        // Бейдж здания на участке: готовая постройка (иконка, цвет, статус)
        // или стройка (иконка приглушена, кольцо прогресса по времени).
        function drawBuildingBadge(ctx, bx, by, R, def, entry, nowMs) {
            const constructing = entry.status !== "built";
            const color = def.color || "#ffd76a";
            const active = !constructing && entry.working !== false;
            ctx.save();
            ctx.beginPath();
            ctx.arc(bx, by, R, 0, Math.PI * 2);
            const glow = ctx.createRadialGradient(bx, by, R * 0.55, bx, by, R * 1.95);
            glow.addColorStop(0, G.hexToRgba(color, constructing ? 0.1 : active ? 0.24 : 0.1));
            glow.addColorStop(1, G.hexToRgba(color, 0));
            ctx.fillStyle = glow;
            ctx.fill();

            ctx.beginPath();
            ctx.arc(bx, by, R, 0, Math.PI * 2);
            ctx.fillStyle = constructing ? "rgba(8,20,31,0.8)" : "rgba(8,20,31,0.9)";
            ctx.fill();

            if (constructing) {
                ctx.lineWidth = Math.max(1.7, R * 0.13);
                ctx.strokeStyle = "rgba(170,205,225,0.28)";
                ctx.stroke();
                const started = Number(entry.started_at) || 0;
                const finishes = Number(entry.finishes_at) || started;
                const total = Math.max(1, finishes - started);
                const progress = G.clamp((nowMs - started) / total, 0, 1);
                if (progress > 0) {
                    ctx.beginPath();
                    ctx.arc(bx, by, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
                    ctx.strokeStyle = "#ffd76a";
                    ctx.lineCap = "round";
                    ctx.stroke();
                }
                Game.drawGlyph(ctx, def.icon, bx, by - R * 0.02, R * 1.86, "rgba(214,232,244,0.6)");
                ctx.restore();
                return;
            }

            ctx.lineWidth = Math.max(1.7, R * 0.12);
            ctx.strokeStyle = G.hexToRgba(color, active ? 0.95 : 0.55);
            ctx.stroke();
            Game.drawGlyph(ctx, def.icon, bx, by - R * 0.02, R * 1.86, active ? color : G.hexToRgba(color, 0.58));

            if (entry.state === "no_worker" || entry.state === "starving") {
                const c = entry.state === "starving" ? "#ff7b6b" : "#ffb347";
                const dx = bx + R * 0.78;
                const dy = by - R * 0.78;
                const dr = Math.max(4.6, R * 0.37);
                ctx.beginPath();
                ctx.arc(dx, dy, dr, 0, Math.PI * 2);
                ctx.fillStyle = c;
                ctx.fill();
                ctx.lineWidth = Math.max(1.2, dr * 0.28);
                ctx.strokeStyle = "rgba(8,20,31,0.92)";
                ctx.stroke();
                ctx.fillStyle = "#1b1206";
                ctx.font = "800 " + Math.round(dr * 1.5) + 'px system-ui, -apple-system, "Segoe UI", sans-serif';
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText("!", dx, dy + dr * 0.05);
            }
            ctx.restore();
        }

        function render(ctx, vw, vh, now) {
            view.vw = vw;
            view.vh = vh;
            camera.update(now);
            ctx.clearRect(0, 0, vw, vh);
            if (!sector) return;
            const nowMs = clock();

            const cam = camera;
            const z = cam.zoom;
            const sx = (wx) => (wx - cam.x) * z + vw / 2;
            const sy = (wy) => (wy - cam.y) * z + vh / 2;
            const t = (now - t0) / 1000;
            const tx = sx(0);
            const ty = sy(0);
            const size = Geo.CANVAS * z;

            // 1. Свечение под парящим островом
            const gx = sx(1024);
            const gy = sy(1690);
            ctx.save();
            ctx.translate(gx, gy);
            ctx.scale(1, 0.34);
            const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 960 * z);
            glow.addColorStop(0, "rgba(74,166,190,0.34)");
            glow.addColorStop(0.55, "rgba(40,110,140,0.15)");
            glow.addColorStop(1, "rgba(10,30,45,0)");
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(0, 0, 960 * z, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            // 2. Тайл биома
            const img = Game.Assets.sector(sector.biome);
            if (img) ctx.drawImage(img, tx, ty, size, size);
            else drawFallbackTile(ctx, tx, ty, size, sector.biome);

            // 3. Дымка на закрытых участках
            drawFog(ctx, tx, ty, size, z, sx, sy);

            // 4. Сетка 19 участков
            const open = sector.open_plots || [];
            const plots = G.plots();
            const ps = G.plotSize();
            const halfW = ps.halfW * z;
            const halfH = ps.halfH * z;
            for (let i = 0; i < plots.length; i += 1) {
                const p = plots[i];
                const pcx = sx(p.x);
                const pcy = sy(p.y);
                const isOpen = open.indexOf(p.num) !== -1;
                const isSel = selectedPlot === p.num;
                const pts = G.hexPoints(pcx, pcy, halfW, halfH);
                pathPoly(ctx, pts);
                if (isOpen) {
                    if (isSel) {
                        const pulse = 0.5 + 0.5 * Math.sin(t * 5);
                        ctx.fillStyle = "rgba(255,214,102,0.17)";
                        ctx.fill();
                        ctx.strokeStyle = "rgba(255,214,102," + (0.16 + 0.16 * pulse).toFixed(3) + ")";
                        ctx.lineWidth = 6.5;
                        ctx.stroke();
                        ctx.setLineDash([]);
                        ctx.strokeStyle = "#ffd76a";
                        ctx.lineWidth = 2.3;
                        ctx.stroke();
                    } else {
                        ctx.fillStyle = "rgba(6,20,30,0.03)";
                        ctx.fill();
                        ctx.setLineDash([6, 4.5]);
                        ctx.strokeStyle = "rgba(228,247,255,0.64)";
                        ctx.lineWidth = 1.5;
                        ctx.stroke();
                        ctx.setLineDash([]);
                    }
                } else {
                    ctx.setLineDash([3, 5]);
                    ctx.strokeStyle = "rgba(200,226,242,0.25)";
                    ctx.lineWidth = 1.15;
                    ctx.stroke();
                    ctx.setLineDash([]);
                }
            }

            // 5. Бейдж столицы и номера участков
            const fs = Math.round(G.clamp(46 * z, 11, 18));
            ctx.save();
            ctx.font = FACE_FONT.replace("%s", String(fs));
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            for (let i = 0; i < plots.length; i += 1) {
                const p = plots[i];
                const pcx = sx(p.x);
                const pcy = sy(p.y);
                const isOpen = open.indexOf(p.num) !== -1;
                const b = sector.plots && sector.plots[String(p.num)];
                const building = b && b.building;
                const isCapital = p.num === Game.CAPITAL_PLOT && building === "capital";
                let ny = pcy;
                if (isCapital) {
                    const R = G.clamp(58 * z * 1.42, 16.5, 33);
                    const by = pcy - halfH * 0.16;
                    drawCrownBadge(ctx, pcx, by, R);
                    ny = by + R + fs * 0.95;
                    ctx.lineWidth = 3.4;
                    ctx.strokeStyle = "rgba(6,16,24,0.85)";
                    ctx.strokeText(String(p.num), pcx, ny);
                    ctx.fillStyle = "#ffe8a4";
                    ctx.fillText(String(p.num), pcx, ny);
                    continue;
                }
                const label = String(p.num);
                const def = isOpen && b && building && building !== "capital" ? catalog[building] : null;
                if (isOpen && b && def) {
                    const R = G.clamp(44 * z * 1.45, 13, 27);
                    const by = pcy - halfH * 0.14;
                    drawBuildingBadge(ctx, pcx, by, R, def, b, nowMs);
                    ny = by + R + fs * 0.84;
                    ctx.font = FACE_FONT.replace("%s", String(fs));
                    ctx.textAlign = "center";
                    ctx.textBaseline = "middle";
                    if (b.status !== "built") {
                        const txt = fmtRemain((Number(b.finishes_at) || 0) - nowMs);
                        ctx.lineWidth = 3.2;
                        ctx.strokeStyle = "rgba(6,16,24,0.85)";
                        ctx.strokeText(txt, pcx, ny);
                        ctx.fillStyle = "#ffe08a";
                        ctx.fillText(txt, pcx, ny);
                    } else {
                        ctx.lineWidth = 3.2;
                        ctx.strokeStyle = "rgba(6,16,24,0.85)";
                        ctx.strokeText(label, pcx, ny);
                        ctx.fillStyle = "rgba(245,252,255,0.92)";
                        ctx.fillText(label, pcx, ny);
                    }
                } else if (isOpen) {
                    ctx.lineWidth = 3.2;
                    ctx.strokeStyle = "rgba(6,16,24,0.82)";
                    ctx.strokeText(label, pcx, ny + 0.5);
                    ctx.fillStyle = "rgba(245,252,255,0.9)";
                    ctx.fillText(label, pcx, ny + 0.5);
                } else {
                    ctx.lineWidth = 2.4;
                    ctx.strokeStyle = "rgba(8,18,27,0.55)";
                    ctx.strokeText(label, pcx, ny + 0.5);
                    ctx.fillStyle = "rgba(212,232,244,0.48)";
                    ctx.fillText(label, pcx, ny + 0.5);
                }
            }
            ctx.restore();

            // Тонкая рамка владельца по контуру сектора (очень мягко)
            if (country && country.color) {
                void country;
            }
        }

        function onTap(sx0, sy0) {
            if (!sector) return;
            const w = camera.screenToWorld(sx0, sy0, view.vw, view.vh);
            const p = G.hitPlot(w.x, w.y);
            if (!p) {
                if (app && typeof app.onSectorBackgroundTap === "function") app.onSectorBackgroundTap();
                return;
            }
            const open = (sector.open_plots || []).indexOf(p.num) !== -1;
            const b = sector.plots && sector.plots[String(p.num)];
            if (app && typeof app.onSectorPlotTap === "function") {
                app.onSectorPlotTap({
                    num: p.num,
                    ring: p.ring,
                    open,
                    building: b && b.building ? b.building : null,
                    status: b && b.status ? b.status : null,
                });
            }
        }

        return {
            camera,
            enter,
            setData,
            setClock,
            resize,
            render,
            onTap,
            home,
            zoomBy,
            setSelected,
        };
    };
})(typeof window !== "undefined" ? window : globalThis);
