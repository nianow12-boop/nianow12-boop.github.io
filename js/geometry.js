// Геометрия мира и сектора: координаты гексов, 19 участков, попадания пальцем.
(function (root) {
    "use strict";
    const Game = (root.Game = root.Game || {});
    const Geo = Game.GEO;

    function cellKey(q, r) {
        return q + "," + r;
    }

    // Центр гекса (q, r) в мировых координатах (px шаблона), Сердце мира = (0, 0).
    function worldCenter(q, r) {
        return { x: Geo.W * (q + r / 2), y: 1.5 * Geo.HS * r };
    }

    // Точка внутри вытянутого по горизонтали шестиугольника (pointy-top, сжатие K).
    function pointInHex(dx, dy, halfW, halfH) {
        const ax = Math.abs(dx);
        const ay = Math.abs(dy);
        if (ax > halfW) return false;
        return ay <= halfH - (halfH / halfW) * ax;
    }

    function pointInWorldHex(wx, wy, cx, cy) {
        return pointInHex(wx - cx, wy - cy, Geo.W / 2, Geo.HS);
    }

    // 19 участков сектора: нумерация 1..19 рядами сверху вниз (как на шаблоне).
    let cachedPlots = null;
    function plots() {
        if (cachedPlots) return cachedPlots;
        const raw = [];
        for (let r = -2; r <= 2; r += 1) {
            const qMin = Math.max(-2, -2 - r);
            const qMax = Math.min(2, 2 - r);
            for (let q = qMin; q <= qMax; q += 1) {
                const ring = (Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2;
                raw.push({
                    q, r, ring,
                    x: Geo.CX + Game.WP * (q + r / 2),
                    y: Geo.CY + 1.5 * Game.HSP * r,
                });
            }
        }
        raw.sort((a, b) => a.r - b.r || a.x - b.x);
        cachedPlots = raw.map((p, i) => ({
            num: i + 1, ring: p.ring, q: p.q, r: p.r, x: p.x, y: p.y,
        }));
        return cachedPlots;
    }

    function plotSize() {
        return { halfW: Game.WP / 2, halfH: Game.HSP };
    }

    // Экранные вершины гекса (pointy-top): T, TR, BR, B, BL, TL.
    function hexPoints(cx, cy, halfW, halfH) {
        return [
            [cx, cy - halfH],
            [cx + halfW, cy - halfH / 2],
            [cx + halfW, cy + halfH / 2],
            [cx, cy + halfH],
            [cx - halfW, cy + halfH / 2],
            [cx - halfW, cy - halfH / 2],
        ];
    }

    // Попадание в участок по координатам шаблона (с небольшим запасом для пальца).
    function hitPlot(wx, wy) {
        const list = plots();
        const { halfW, halfH } = plotSize();
        for (let i = 0; i < list.length; i += 1) {
            const p = list[i];
            if (pointInHex(wx - p.x, wy - p.y, halfW, halfH)) return p;
        }
        // запас: ближайший центр в пределах 0.82 радиуса участка
        let best = null;
        let bestD = Infinity;
        for (let i = 0; i < list.length; i += 1) {
            const p = list[i];
            const dx = wx - p.x;
            const dy = wy - p.y;
            const d = Math.hypot(dx, dy / Geo.K);
            if (d < bestD) { bestD = d; best = p; }
        }
        return best && bestD <= Game.SP * 0.82 ? best : null;
    }

    function formatCoords(q, r) {
        return "(" + q + "; " + r + ")";
    }

    function clamp(v, lo, hi) {
        return v < lo ? lo : v > hi ? hi : v;
    }

    function hexToRgba(hex, alpha) {
        const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ""));
        if (!m) return "rgba(231,181,73," + alpha + ")";
        const n = parseInt(m[1], 16);
        return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + alpha + ")";
    }

    // Безопасное скругление прямоугольника (roundRect есть не во всех WebView).
    function roundRect(ctx, x, y, w, h, r) {
        const rr = Math.min(r, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo(x + rr, y);
        ctx.arcTo(x + w, y, x + w, y + h, rr);
        ctx.arcTo(x + w, y + h, x, y + h, rr);
        ctx.arcTo(x, y + h, x, y, rr);
        ctx.arcTo(x, y, x + w, y, rr);
        ctx.closePath();
    }

    Game.geo = {
        cellKey, worldCenter, pointInHex, pointInWorldHex, plots, plotSize,
        hexPoints, hitPlot, formatCoords, clamp, hexToRgba, roundRect,
    };
})(typeof window !== "undefined" ? window : globalThis);
