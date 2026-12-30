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
    };

    Game.icon = function (name, size, strokeWidth) {
        const s = size || 20;
        const body = P[name] || P.info;
        return '<svg class="ico" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + body + "</svg>";
    };
    Game.ICONS = P;
})(typeof window !== "undefined" ? window : globalThis);
