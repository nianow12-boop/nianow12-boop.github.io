// Набор SVG-иконок интерфейса (инлайновые, цвет наследуется через currentColor).
(function (root) {
    "use strict";
    const Game = (root.Game = root.Game || {});

    const P = {
        crown: '<path d="M3 18h18l-1.2-9.5-4.6 3.6L12 5.5 8.8 12.1 4.2 8.5 3 18Z" fill="currentColor"/><path d="M4.5 20.2h15" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
        home: '<path d="M4 11.5 12 4l8 7.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M6.2 10.2V20h11.6v-9.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 20v-5.2h4V20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
        globe: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 12h18M12 3c2.8 2.6 4.2 5.6 4.2 9s-1.4 6.4-4.2 9c-2.8-2.6-4.2-5.6-4.2-9S9.2 5.6 12 3Z" fill="none" stroke="currentColor" stroke-width="1.8"/>',
        close: '<path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
        plus: '<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
        minus: '<path d="M5 12h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
        compass: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="m15.5 8.5-2.1 5-5 2.1 2.1-5 5-2.1Z" fill="currentColor"/>',
        market: '<path d="M4 10h16l-1.5-4.5h-13L4 10Z" fill="currentColor"/><path d="M5.5 10v9h13v-9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 19v-5h6v5M8 10v1.5M12 10v1.5M16 10v1.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
        food: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M2 21c0-3 1.9-5.4 5.1-6C9.5 14.5 12 13 13 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
        wood: '<rect x="2.5" y="7" width="19" height="10" rx="4.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="7.8" cy="12" r="2.1" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12.5 10.2h6M12.5 13.8h6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
        stone: '<path d="M3.5 16.5 6 8.5l5.5-3.5 5 3.5 4 7.5-3 3.5h-11l-3-3Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="m9.5 9.5 2 4 3.5-1.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
        iron: '<path d="M3 18h18l-2-5.5H8.5L6 8.5H3.8L3 18Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8.5 12.5h10.8" stroke="currentColor" stroke-width="1.8"/>',
        gold: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="m12 7.2 1.4 2.9 3.2.4-2.3 2.2.6 3.2-2.9-1.6-2.9 1.6.6-3.2L7.4 10.5l3.2-.4L12 7.2Z" fill="currentColor"/>',
        influence: '<path d="M6 21V4M6 4h11.5l-2.6 3.6 2.6 3.6H6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
        users: '<circle cx="9" cy="8" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M2.8 20c.5-3.6 2.9-5.6 6.2-5.6s5.7 2 6.2 5.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M16 5.2a3 3 0 0 1 0 5.8M17.5 14.6c2 .6 3.3 2.4 3.7 5.1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
        flag: '<path d="M6 21V4M6 4h11.5l-2.6 3.6 2.6 3.6H6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
        arrowRight: '<path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
        info: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 11v6M12 7.4v.2" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
        lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="currentColor" stroke-width="2"/>',
        map: '<path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2V6Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 4v14M15 6v14" stroke="currentColor" stroke-width="1.8"/>',
        clock: '<circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.2V12l3.2 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
        trash: '<path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l.9 12.2h9.2L17.5 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 10.6v5.2M14 10.6v5.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
        swap: '<path d="M4 8.5h14.5M14.5 4.5l4 4-4 4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 15.5H5.5M9.5 11.5l-4 4 4 4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
        clockPlus: '<circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.6V12l2.8 1.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    };

    // Иконки зданий: одни и те же фигуры для DOM (SVG) и канваса (Path2D).
    // Формат: [режим, SVG path data]; режим "fill" или "stroke".
    const GLYPHS = {
        farm: [
            ["stroke", "M12 21V6.4"],
            ["fill", "M12 6.8C10.6 5.6 10.6 3.6 12 2c1.4 1.6 1.4 3.6 0 4.8Z"],
            ["fill", "M12 9.2c2.2-.3 3.7-1.6 4.5-3.8-2.3.1-3.9 1.4-4.5 3.8Z"],
            ["fill", "M12 9.2c-2.2-.3-3.7-1.6-4.5-3.8 2.3.1 3.9 1.4 4.5 3.8Z"],
            ["fill", "M12 13.2c2.2-.3 3.7-1.6 4.5-3.8-2.3.1-3.9 1.4-4.5 3.8Z"],
            ["fill", "M12 13.2c-2.2-.3-3.7-1.6-4.5-3.8 2.3.1 3.9 1.4 4.5 3.8Z"],
            ["fill", "M12 17.2c2.2-.3 3.7-1.6 4.5-3.8-2.3.1-3.9 1.4-4.5 3.8Z"],
            ["fill", "M12 17.2c-2.2-.3-3.7-1.6-4.5-3.8 2.3.1 3.9 1.4 4.5 3.8Z"],
        ],
        lumber: [
            ["fill", "M7.5 2.8 3 10h2.8l-3.4 5.5h4V21h2.2v-5.5h4L9.2 10H12L7.5 2.8Z"],
            ["fill", "M16.8 7 13.4 12.5h1.8l-2.2 4h2.2V20h2.2v-3.5h2.2l-2.2-4h1.8L16.8 7Z"],
            ["stroke", "M2.5 21h19"],
        ],
        quarry: [
            ["stroke", "M2.8 19.5 9 8l4 7.2 2.2-3.6 5.8 7.9H2.8Z"],
            ["fill", "M7.1 12.8 9 9.5l1.9 3.3-1.9-1.1-1.9 1.1Z"],
        ],
        mine: [
            ["fill", "M6 9.3 8.6 5.6l2.6 3.7H6Z"],
            ["fill", "M11.9 9.3 14.4 6l2.5 3.3h-5Z"],
            ["stroke", "M3.5 9.5h17l-2.2 7.2H5.7L3.5 9.5Z"],
            ["fill", "M8 17.1a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8Z"],
            ["fill", "M16 17.1a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8Z"],
        ],
        goldmine: [
            ["stroke", "M3 19.5l2.4-5.6h9.2l2.4 5.6H3Z"],
            ["stroke", "M10.4 13.9l2.1-4.5h4.7l2.2 4.5h-9Z"],
            ["stroke", "M7.4 16.7h5.2M13.3 11.7h3.4"],
            ["stroke", "M19.7 3.6v3.4M18 5.3h3.4"],
        ],
        house: [
            ["stroke", "M2.8 11.6 12 3.8l9.2 7.8"],
            ["stroke", "M5.4 10.4v9.8h13.2v-9.8"],
            ["stroke", "M10 20.2v-5.4h4v5.4"],
            ["fill", "M7.8 12.8h2.4v2.2H7.8z"],
        ],
        guild: [
            ["stroke", "M12 4.2v16.3"],
            ["fill", "M12 2.2a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4Z"],
            ["stroke", "M5 7.4h14"],
            ["stroke", "M5 7.4 2.4 13.6a3.1 3.1 0 0 0 5.2 0L5 7.4Z"],
            ["stroke", "M19 7.4l-2.6 6.2a3.1 3.1 0 0 0 5.2 0L19 7.4Z"],
            ["stroke", "M8.2 20.5h7.6"],
        ],
    };

    function glyphSvg(shapes) {
        return shapes.map(([mode, d]) =>
            '<path d="' + d + '" fill="' + (mode === "fill" ? "currentColor" : "none") +
            '" stroke="' + (mode === "fill" ? "none" : "currentColor") +
            '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'
        ).join("");
    }
    Object.keys(GLYPHS).forEach((id) => { P[id] = glyphSvg(GLYPHS[id]); });

    Game.icon = function (name, size, strokeWidth) {
        const s = size || 20;
        const body = P[name] || P.info;
        return '<svg class="ico" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + body + "</svg>";
    };

    // Рисует иконку здания на канвасе (размер size — сторона квадрата 24×24).
    Game.drawGlyph = function (ctx, id, cx, cy, size, color) {
        const shapes = GLYPHS[id];
        if (!shapes || typeof Path2D === "undefined") return false;
        ctx.save();
        ctx.translate(cx - size / 2, cy - size / 2);
        ctx.scale(size / 24, size / 24);
        ctx.fillStyle = color;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.0;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (let i = 0; i < shapes.length; i += 1) {
            const mode = shapes[i][0];
            const path = new Path2D(shapes[i][1]);
            if (mode === "fill") ctx.fill(path);
            else ctx.stroke(path);
        }
        ctx.restore();
        return true;
    };

    Game.ICONS = P;
    Game.GLYPHS = GLYPHS;
})(typeof window !== "undefined" ? window : globalThis);
