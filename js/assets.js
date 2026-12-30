// Загрузка и кэш изображений (WebP-ассеты биомов, туман).
(function (root) {
    "use strict";
    const Game = (root.Game = root.Game || {});

    const images = new Map();   // ключ -> HTMLImageElement | null
    const loading = new Map();  // ключ -> Promise<HTMLImageElement|null>

    function load(key, src) {
        if (images.has(key)) return Promise.resolve(images.get(key));
        if (loading.has(key)) return loading.get(key);
        const promise = new Promise((resolve) => {
            const img = new Image();
            img.decoding = "async";
            img.onload = () => {
                images.set(key, img);
                loading.delete(key);
                resolve(img);
            };
            img.onerror = () => {
                console.warn("Не удалось загрузить ассет:", src);
                images.set(key, null);
                loading.delete(key);
                resolve(null);
            };
            img.src = src;
        });
        loading.set(key, promise);
        return promise;
    }

    function get(key) {
        return images.has(key) ? images.get(key) : null;
    }

    const biomeKeys = () => Game.BIOMES.map((b) => b.key);

    function loadWorldTile(biome) {
        return load("world:" + biome, "assets/world/" + biome + ".webp");
    }
    function loadSectorTile(biome) {
        return load("sector:" + biome, "assets/sector/" + biome + ".webp");
    }
    function loadFog() {
        return load("fog", "assets/sector/fog-start.webp");
    }

    let restPromise = null;

    const Assets = {
        world(biome) {
            return get("world:" + (biome || "plain"));
        },
        sector(biome) {
            return get("sector:" + (biome || "plain"));
        },
        fog() {
            return get("fog");
        },
        preloadCore() {
            return Promise.all([].concat(biomeKeys().map(loadWorldTile), [loadFog()]));
        },
        preloadRest() {
            if (!restPromise) {
                restPromise = Promise.all(biomeKeys().map(loadSectorTile));
            }
            return restPromise;
        },
        ensureSector(biome) {
            return loadSectorTile(biome);
        },
        ensureWorld(biome) {
            return loadWorldTile(biome);
        },
    };

    Game.Assets = Assets;
})(typeof window !== "undefined" ? window : globalThis);
