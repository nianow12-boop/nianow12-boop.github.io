// HTTP-клиент к API игры (Vercel Functions).
(function (root) {
    "use strict";
    const Game = (root.Game = root.Game || {});

    class ApiError extends Error {
        constructor(status, message) {
            super(message);
            this.name = "ApiError";
            this.status = status;
        }
    }

    function networkError() {
        return new ApiError(0, "Не удалось связаться с сервером. Проверь интернет и попробуй ещё раз.");
    }

    async function request(path, options) {
        const opts = options || {};
        const timeout = opts.timeout || 15000;
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), timeout);
        const headers = {};
        if (opts.initData) headers["Authorization"] = "tma " + opts.initData;
        if (opts.body != null) headers["Content-Type"] = "application/json";

        let res;
        try {
            res = await fetch(Game.API_BASE + path, {
                method: opts.method || "GET",
                headers,
                body: opts.body != null ? JSON.stringify(opts.body) : undefined,
                signal: ctrl.signal,
                cache: "no-store",
            });
        } catch (err) {
            throw networkError();
        } finally {
            clearTimeout(timer);
        }

        let data = null;
        try { data = await res.json(); } catch (err) { data = null; }
        if (!res.ok || !data || data.ok !== true) {
            const msg = data && typeof data.error === "string" && data.error
                ? data.error
                : "Сервер вернул ошибку (" + res.status + "). Попробуй ещё раз.";
            throw new ApiError(res.status, msg);
        }
        return data;
    }

    Game.ApiError = ApiError;
    Game.api = {
        getWorld(initData) {
            return request("/api/world", { initData: initData || "" });
        },
        found(initData, payload) {
            return request("/api/found", {
                method: "POST",
                initData: initData || "",
                body: payload,
                timeout: 20000,
            });
        },
        build(initData, payload) {
            return request("/api/build", {
                method: "POST",
                initData: initData || "",
                body: payload,
                timeout: 20000,
            });
        },
        demolish(initData, payload) {
            return request("/api/demolish", {
                method: "POST",
                initData: initData || "",
                body: payload,
                timeout: 20000,
            });
        },
        trade(initData, payload) {
            return request("/api/trade", {
                method: "POST",
                initData: initData || "",
                body: payload,
                timeout: 20000,
            });
        },
        offers(initData, payload) {
            return request("/api/offers", {
                method: "POST",
                initData: initData || "",
                body: payload,
                timeout: 20000,
            });
        },
    };
})(typeof window !== "undefined" ? window : globalThis);
