// Конфигурация Mini-App: адрес API, геометрия шаблона, биомы и цвета стран.
// Константы геометрии — из concepts/DESIGN.md §13 (шаблон 2048×2048).
(function (root) {
    "use strict";
    const Game = (root.Game = root.Game || {});

    Game.API_BASE = "https://world-states-api.vercel.app";

    // Геометрия мирового гекса (2048×2048, pointy-top, сжатие 45°).
    Game.GEO = {
        CANVAS: 2048,
        CX: 1024,
        CY: 249.04 + 673.88, // центр лица = 922.92
        W: 1650.64,           // ширина лица гекса
        HS: 673.88,           // половина высоты лица
        K: 0.7071,
        HEART: { q: 0, r: 0 },
        SECTOR_CENTER_X: 1024,
        SECTOR_CENTER_Y: 1020, // визуальный центр острова (лицо + юбка)
        SECTOR_BBOX: { x0: 199, y0: 249, x1: 1849, y1: 1792 },
    };

    // Участки сектора: радиус 172 px, шаг 1,5·HSP по вертикали.
    Game.SP = 172.0;
    Game.WP = Math.sqrt(3) * Game.SP; // 297.91
    Game.HSP = Game.GEO.K * Game.SP;  // 121.62
    Game.START_OPEN_PLOTS = [5, 6, 9, 10, 11, 14, 15];
    Game.CAPITAL_PLOT = 10;

    // Биомы: порядок карточек в окне выбора. Бонусы — черновик из DESIGN.md §5.
    Game.BIOMES = [
        {
            key: "plain", name: "Равнина", tag: "Универсальный старт",
            plus: "Всё по среднему: стройка, урожай, армия.",
            minus: "Нет ярко выраженного бонуса.",
        },
        {
            key: "forest", name: "Лес", tag: "Дерево и засады",
            plus: "Много дерева · лучники и засады.",
            minus: "Меньше руды (железа и золота).",
        },
        {
            key: "swamp", name: "Болото", tag: "Провизия и оборона",
            plus: "Быстрый рост провизии · сильная оборона.",
            minus: "Дорогая стройка · слабая мобильность.",
        },
        {
            key: "winter", name: "Зимние горы", tag: "Руда и крепости",
            plus: "Много руды: камень, железо, золото · тяжёлая пехота.",
            minus: "Мало еды · дорогая стройка.",
        },
        {
            key: "desert", name: "Пустыня", tag: "Золото и налёты",
            plus: "Много золота · дешёвая армия для налётов.",
            minus: "Мало еды · нет дерева.",
        },
    ];
    Game.BIOME_BY_KEY = {};
    Game.BIOMES.forEach((b) => { Game.BIOME_BY_KEY[b.key] = b; });

    // Цвета держав (совпадают с backend/lib/world.js COLORS).
    Game.COLORS = [
        { hex: "#e7b549", name: "Золото" },
        { hex: "#4fbe7b", name: "Изумруд" },
        { hex: "#4f8fe0", name: "Лазурь" },
        { hex: "#d9644f", name: "Терракота" },
        { hex: "#a66be0", name: "Аметист" },
        { hex: "#3fbfc7", name: "Бирюза" },
        { hex: "#e07ab0", name: "Роза" },
        { hex: "#8a9bb0", name: "Сталь" },
    ];
    Game.colorName = function (hex) {
        const found = Game.COLORS.find((c) => c.hex.toLowerCase() === String(hex).toLowerCase());
        return found ? found.name : "Цвет";
    };

    // Ресурсы для панели сектора (ключи совпадают с backend).
    // gen — родительный падеж для цен и наград («20 дерева»).
    Game.RESOURCES = [
        { key: "food", name: "Провизия", short: "еда", gen: "еды", icon: "food", color: "#8fe08f" },
        { key: "wood", name: "Дерево", short: "дерево", gen: "дерева", icon: "wood", color: "#d9a86c" },
        { key: "stone", name: "Камень", short: "камень", gen: "камня", icon: "stone", color: "#b9c6d2" },
        { key: "iron", name: "Железо", short: "железо", gen: "железа", icon: "iron", color: "#9fb4c9" },
        { key: "gold", name: "Золото", short: "золото", gen: "золота", icon: "gold", color: "#ffd76a" },
        { key: "influence", name: "Влияние", short: "влияние", gen: "влияния", icon: "influence", color: "#8fd8ff" },
    ];
    Game.RES_BY_KEY = {};
    Game.RESOURCES.forEach((r) => { Game.RES_BY_KEY[r.key] = r; });
})(typeof window !== "undefined" ? window : globalThis);
