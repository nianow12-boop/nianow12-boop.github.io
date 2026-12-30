// Логика Mini-App: загрузка мира, онбординг (биом → гекс → основание),
// переключение мира и сектора, карточки, интеграция с Telegram WebApp.
(function (root) {
    "use strict";
    const Game = root.Game;
    const G = Game.geo;
    const Icons = Game.icon;
    const api = Game.api;

    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (ch) => (
        { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]
    ));

    const state = {
        tg: null,
        auth: { initData: "", source: "anonymous" },
        screen: "loading", // loading | error | world | sector
        view: null,
        me: null,
        vw: 390,
        vh: 780,
        dpr: 1,
        ctx: null,
        worldScene: null,
        sectorScene: null,
        activeSectorKey: null,
        onboardingBiome: null,
        pendingFree: null,
        sheet: null, // { type: 'biome' | 'found' | 'info', ... }
        foundDraft: null,
        founding: false,
        selectedPlot: null,
        buildPick: null,
        plotBusy: false,
        demolishAsk: false,
        buildings: {},
        serverOffset: 0,
        pollTimer: null,
        clockTimer: null,
        pollBusy: false,
        buildDoneKey: null,
        worldSeen: false,
        refreshSeq: 0,
        toastTimer: null,
    };

    let els = {};

    // ---------- Telegram и авторизация ----------

    function onTelegramBack() {
        if (state.sheet) {
            if (state.sheet.dismissible !== false) closeSheet();
            return;
        }
        if (state.selectedPlot != null) {
            clearPlotSelection();
            return;
        }
        if (state.screen === "sector") goWorld();
    }

    function initTelegram() {
        const tg = root.Telegram && root.Telegram.WebApp;
        if (!tg) return null;
        try {
            tg.ready();
            tg.expand();
            if (tg.platform && tg.platform !== "unknown") {
                if (tg.setHeaderColor) tg.setHeaderColor("#071620");
                if (tg.setBackgroundColor) tg.setBackgroundColor("#071620");
                if (tg.disableVerticalSwipes) tg.disableVerticalSwipes();
            }
            if (tg.onEvent) tg.onEvent("backButtonClicked", onTelegramBack);
        } catch (err) {
            console.warn("Telegram WebApp:", err);
        }
        return tg;
    }

    function resolveAuth() {
        const tg = state.tg;
        const tgInit = tg && typeof tg.initData === "string" ? tg.initData : "";
        if (tgInit) return { initData: tgInit, source: "telegram" };

        let local = false;
        try {
            local = location.protocol === "file:" ||
                ["localhost", "127.0.0.1", "[::1]"].indexOf(location.hostname) !== -1;
        } catch (err) { local = false; }

        if (local) {
            let dev = "";
            try {
                const m = /^#dev=(.+)$/.exec(location.hash || "");
                if (m) {
                    try { dev = decodeURIComponent(m[1]); } catch (err) { dev = ""; }
                    try { history.replaceState(null, "", location.pathname + location.search); } catch (err) { /* ignore */ }
                }
                if (!dev) {
                    try { dev = localStorage.getItem("gwm_dev_init") || ""; } catch (err) { dev = ""; }
                }
            } catch (err) { dev = ""; }
            if (dev) return { initData: dev, source: "dev" };
        }
        return { initData: "", source: "anonymous" };
    }

    function syncBackButton() {
        const bb = state.tg && state.tg.BackButton;
        if (!bb) return;
        const show = state.screen === "sector" || !!state.sheet || state.selectedPlot != null;
        try {
            if (show) bb.show(); else bb.hide();
        } catch (err) { /* ignore */ }
    }

    // ---------- Загрузка и ошибки ----------

    function showLoading(sub) {
        stopSectorTimers();
        state.screen = "loading";
        els.screenError.classList.add("hidden");
        els.screenLoading.classList.remove("hidden");
        els.hud.classList.add("hidden");
        els.worldUi.classList.add("hidden");
        els.sectorUi.classList.add("hidden");
        els.zoomControls.classList.add("hidden");
        if (sub) els.loadingSub.textContent = sub;
    }

    function showError(title, text) {
        stopSectorTimers();
        state.screen = "error";
        els.screenLoading.classList.add("hidden");
        els.screenError.classList.remove("hidden");
        els.hud.classList.add("hidden");
        els.worldUi.classList.add("hidden");
        els.sectorUi.classList.add("hidden");
        els.zoomControls.classList.add("hidden");
        els.errorTitle.textContent = title;
        els.errorText.textContent = text;
        els.btnRetry.disabled = false;
        closeSheet();
        clearPlotSelection();
        syncBackButton();
    }

    async function loadInitial() {
        showLoading("Готовим карту…");
        resizeCanvas();
        try {
            await Game.Assets.preloadCore();
            Game.Assets.preloadRest();
            showLoading("Соединяемся с сервером…");
            const data = await api.getWorld(state.auth.initData);
            applyView(data);
            const me = state.me;
            if (me && me.country && me.sectors && me.sectors.length) {
                openSector(me.sectors[0], { first: true });
            } else {
                showWorld({ focus: "fit" });
                if (state.auth.source !== "anonymous" && me && !me.country) {
                    setTimeout(() => {
                        if (state.screen === "world" && !state.sheet) openBiomeSheet();
                    }, 260);
                }
            }
        } catch (err) {
            showLoading("Соединяемся с сервером…");
            showError(
                err && err.status === 401 ? "Не удалось войти" : "Не удалось загрузить мир",
                (err && err.message) || "Неизвестная ошибка. Попробуй ещё раз."
            );
        }
    }

    function applyView(data) {
        state.view = data;
        state.me = data.me || null;
        if (data && Number.isFinite(data.server_now)) {
            state.serverOffset = data.server_now - Date.now();
        }
        const map = {};
        const list = data && data.world && Array.isArray(data.world.buildings) ? data.world.buildings : [];
        list.forEach((b) => { if (b && b.id) map[b.id] = b; });
        state.buildings = map;
    }

    function serverNow() {
        return Date.now() + state.serverOffset;
    }

    function worldPayload() {
        const v = state.view || {};
        return {
            sectors: v.sectors || [],
            free: v.free || [],
            me: state.me,
            world: v.world || {},
        };
    }

    // ---------- HUD и вспомогательное ----------

    function toast(text, kind) {
        const el = els.toast;
        el.textContent = text;
        el.className = "toast show" + (kind ? " " + kind : "");
        clearTimeout(state.toastTimer);
        state.toastTimer = setTimeout(() => { el.className = "toast" + (kind ? " " + kind : ""); }, 3400);
    }

    function formatDate(iso) {
        if (!iso) return "";
        const d = new Date(iso);
        if (isNaN(d.getTime())) return "";
        try {
            return d.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
        } catch (err) { return ""; }
    }

    function paletteColors() {
        const w = state.view && state.view.world;
        const src = w && Array.isArray(w.colors) && w.colors.length ? w.colors : Game.COLORS.map((c) => c.hex);
        const out = src.filter((x) => /^#[0-9a-f]{6}$/i.test(String(x)));
        return out.length ? out : ["#e7b549"];
    }

    function isOwnSector(s) {
        return !!(state.me && state.me.country && s && s.owner && s.owner.id === state.me.country.id);
    }

    function homeSectorDetails() {
        const me = state.me;
        if (!me || !me.country || !Array.isArray(me.sectors) || !me.sectors.length) return null;
        if (state.activeSectorKey) {
            const cur = me.sectors.find((s) => G.cellKey(s.q, s.r) === state.activeSectorKey);
            if (cur) return cur;
        }
        return me.sectors[0];
    }

    function activeSectorDetails() {
        const me = state.me;
        if (!me || !me.country || !Array.isArray(me.sectors) || !me.sectors.length) return null;
        if (state.activeSectorKey) {
            const cur = me.sectors.find((s) => G.cellKey(s.q, s.r) === state.activeSectorKey);
            if (cur) return cur;
        }
        return me.sectors[0];
    }

    // ---------- Экономика: каталог, форматирование ----------

    function catalogList() {
        const w = state.view && state.view.world;
        return w && Array.isArray(w.buildings) ? w.buildings : [];
    }

    function buildingDef(id) {
        return id && state.buildings ? state.buildings[id] || null : null;
    }

    function resMeta(key) {
        return (Game.RES_BY_KEY && Game.RES_BY_KEY[key]) ||
            { key: key, name: key, short: key, gen: key, icon: "info", color: "#ffd76a" };
    }

    function fmtAmount(v) {
        const n = Number(v) || 0;
        if (Math.abs(n - Math.round(n)) < 0.005) return String(Math.round(n));
        return n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
    }

    function fmtRate(v) {
        const n = Number(v) || 0;
        if (Math.abs(n) < 0.005) return "0";
        return (n > 0 ? "+" : "−") + fmtAmount(Math.abs(n));
    }

    function fmtCountdown(ms) {
        const total = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
        const m = Math.floor(total / 60);
        const s = total % 60;
        return m + ":" + (s < 10 ? "0" : "") + s;
    }

    function plural(n, one, few, many) {
        const a = Math.abs(n) % 100;
        const b = a % 10;
        if (a > 10 && a < 20) return many;
        if (b === 1) return one;
        if (b >= 2 && b <= 4) return few;
        return many;
    }

    function costText(cost) {
        return Object.keys(cost || {})
            .map((key) => fmtAmount(cost[key]) + " " + resMeta(key).gen)
            .join(", ");
    }

    function missingText(resources, cost) {
        const out = [];
        Object.keys(cost || {}).forEach((key) => {
            const have = Number(resources && resources[key]) || 0;
            const need = Number(cost[key]) || 0;
            if (have + 1e-9 < need) out.push(Math.ceil(need - have) + " " + resMeta(key).gen);
        });
        return out.join(", ");
    }

    function refundText(cost) {
        const out = [];
        Object.keys(cost || {}).forEach((key) => {
            const back = Math.floor((Number(cost[key]) || 0) * 0.5 + 1e-9);
            if (back > 0) out.push(fmtAmount(back) + " " + resMeta(key).gen);
        });
        return out.length ? out.join(", ") : "ничего";
    }

    function effectText(def) {
        const parts = [];
        Object.keys(def.produces || {}).forEach((key) => {
            parts.push(fmtRate(def.produces[key]) + " " + resMeta(key).gen + "/ч");
        });
        Object.keys(def.upkeep || {}).forEach((key) => {
            parts.push(fmtRate(-Math.abs(def.upkeep[key])) + " " + resMeta(key).gen + "/ч");
        });
        if (def.pop_cap) parts.push("+" + def.pop_cap + " к лимиту жителей");
        if (def.workers > 0) {
            parts.push(def.workers + " " + plural(def.workers, "работник", "работника", "работников"));
        } else {
            parts.push("без работников");
        }
        return parts.join(" · ");
    }

    function setHudWorld() {
        els.hudEmblem.className = "hud-emblem world";
        els.hudEmblem.removeAttribute("style");
        els.hudEmblem.innerHTML = Icons("globe", 20);
        els.hudTitle.textContent = "Мир";
        const st = (state.view && state.view.stats) || {};
        els.hudSub.textContent = "Стран: " + (st.countries || 0) + " · свободных гексов: " + (st.free || 0);
    }

    function setHudSector(sector, country) {
        els.hudEmblem.className = "hud-emblem own";
        els.hudEmblem.style.setProperty("--c", country.color);
        els.hudEmblem.innerHTML = Icons("crown", 20);
        els.hudTitle.textContent = country.name;
        const b = Game.BIOME_BY_KEY[sector.biome];
        els.hudSub.textContent = (b ? b.name : sector.biome) + " · сектор " + G.formatCoords(sector.q, sector.r);
    }

    function updateWorldChrome() {
        const hasCountry = !!(state.me && state.me.country);
        const sectors = (state.view && state.view.sectors) || [];
        const hasForeign = sectors.some((s) => s.kind === "sector" && s.owner && !isOwnSector(s));
        const hasFree = !!((state.view && state.view.free) || []).length;
        const ownLegend = els.worldLegend.querySelector(".lg-own");
        if (ownLegend) ownLegend.classList.toggle("lg-hidden", !hasCountry);
        const fogLegend = els.worldLegend.querySelector(".lg-fog");
        if (fogLegend) fogLegend.classList.toggle("lg-hidden", !hasForeign);
        const freeLegend = els.worldLegend.querySelector(".lg-free-item");
        if (freeLegend) freeLegend.classList.toggle("lg-hidden", !hasFree);
        els.worldLegend.classList.toggle("hidden", !hasCountry && !hasForeign && !hasFree);

        els.btnEnter.classList.toggle("hidden", !hasCountry);
        if (hasCountry) {
            els.btnEnter.innerHTML = Icons("crown", 15) + "<span>В свой сектор</span>";
        }

        const banner = els.worldBanner;
        banner.classList.remove("hidden", "preview", "no-arrow");
        if (state.auth.source === "anonymous") {
            banner.classList.add("preview", "no-arrow");
            els.bannerIco.innerHTML = Icons("info", 18);
            els.bannerText.innerHTML = "<b>Предпросмотр мира.</b> Чтобы основать государство, открой игру из Telegram.";
            els.bannerArrow.innerHTML = "";
            return;
        }
        if (!hasCountry) {
            els.bannerIco.innerHTML = Icons("compass", 18);
            if (!state.onboardingBiome) {
                els.bannerText.innerHTML = "<b>Шаг 1 из 2.</b> Выбери биом своей земли — нажми, чтобы открыть список.";
            } else {
                const b = Game.BIOME_BY_KEY[state.onboardingBiome];
                els.bannerText.innerHTML = "<b>Шаг 2 из 2.</b> Биом «" + (b ? b.name : "") + "» выбран. Коснись золотого гекса на карте.";
            }
            els.bannerArrow.innerHTML = Icons("arrowRight", 16);
            return;
        }
        banner.classList.add("hidden");
    }

    // ---------- Мир ----------

    function showWorld(opts) {
        const o = opts || {};
        stopSectorTimers();
        closeSheet();
        clearPlotSelection();
        state.screen = "world";
        els.screenLoading.classList.add("hidden");
        els.screenError.classList.add("hidden");
        els.hud.classList.remove("hidden");
        els.zoomControls.classList.remove("hidden");
        els.worldUi.classList.remove("hidden");
        els.sectorUi.classList.add("hidden");
        els.canvas.setAttribute("aria-label", "Карта мира");
        setHudWorld();
        updateWorldChrome();

        const hasCountry = !!(state.me && state.me.country);
        const focus = o.focus || (hasCountry ? "me" : "fit");
        const animate = state.worldSeen;
        state.worldSeen = true;
        state.worldScene.enter(worldPayload(), { focus, animate });
        syncBackButton();
        refreshWorldSilent();
    }

    async function refreshWorldSilent() {
        const seq = ++state.refreshSeq;
        try {
            const data = await api.getWorld(state.auth.initData);
            if (seq !== state.refreshSeq) return;
            applyView(data);
            if (state.screen === "world") {
                state.worldScene.refreshData(worldPayload());
                setHudWorld();
                updateWorldChrome();
            }
        } catch (err) {
            // тихое обновление: старая карта остаётся на экране
        }
    }

    function handleWorldTap(hit) {
        if (hit.type === "heart") {
            openHeartSheet();
        } else if (hit.type === "sector") {
            if (isOwnSector(hit.sector)) openSector(hit.sector);
            else openNeighborSheet(hit.sector);
        } else if (hit.type === "free") {
            handleFreeTap(hit.q, hit.r);
        }
    }

    function handleFreeTap(q, r) {
        if (state.auth.source === "anonymous") {
            openInfoSheet({
                kicker: "Свободный гекс",
                title: "Здесь может появиться страна",
                icon: "compass",
                emblemClass: "fog",
                text: "Гекс " + G.formatCoords(q, r) + " свободен. На свободных гексах рядом с миром новые правители основывают свои государства.",
                note: "Чтобы основать здесь государство, открой игру из Telegram.",
                noteClass: "fog",
            });
            return;
        }
        if (state.me && state.me.country) {
            openInfoSheet({
                kicker: "Свободные земли",
                title: "Гекс " + G.formatCoords(q, r),
                icon: "compass",
                emblemClass: "fog",
                text: "Этот гекс ждёт своего правителя. Ты уже правишь страной «" + state.me.country.name + "».",
                note: "Новые государства могут основываться только на свободных гексах рядом с существующим миром.",
                noteClass: "fog",
            });
            return;
        }
        if (!state.onboardingBiome) {
            state.pendingFree = { q, r };
            openBiomeSheet();
            return;
        }
        openFoundSheet(q, r);
    }

    // ---------- Сектор ----------

    function openSector(sectorRef, opts) {
        const me = state.me;
        if (!me || !me.country || !Array.isArray(me.sectors) || !me.sectors.length) {
            showWorld({ focus: "fit" });
            return;
        }
        const key = G.cellKey(sectorRef.q, sectorRef.r);
        const details = me.sectors.find((s) => G.cellKey(s.q, s.r) === key) || me.sectors[0];
        state.activeSectorKey = G.cellKey(details.q, details.r);
        closeSheet();
        clearPlotSelection();
        state.screen = "sector";
        els.screenLoading.classList.add("hidden");
        els.screenError.classList.add("hidden");
        els.hud.classList.remove("hidden");
        els.zoomControls.classList.remove("hidden");
        els.worldUi.classList.add("hidden");
        els.sectorUi.classList.remove("hidden");
        els.canvas.setAttribute("aria-label", "Сектор " + me.country.name);
        setHudSector(details, me.country);
        renderResourceBar(details);
        state.sectorScene.enter(details, me.country, { vw: state.vw, vh: state.vh, buildings: state.buildings });
        Game.Assets.ensureSector(details.biome);
        syncBackButton();
        startSectorTimers();
        void opts;
    }

    // ---------- Таймеры и тихое обновление сектора ----------

    function stopSectorTimers() {
        if (state.pollTimer) { clearInterval(state.pollTimer); state.pollTimer = null; }
        if (state.clockTimer) { clearInterval(state.clockTimer); state.clockTimer = null; }
        state.pollBusy = false;
    }

    function startSectorTimers() {
        stopSectorTimers();
        state.pollTimer = setInterval(() => { refreshSectorSilent(); }, 15000);
        state.clockTimer = setInterval(() => { tickSectorClock(); }, 1000);
    }

    function applySectorData(sec, opts) {
        if (!sec) return;
        const o = opts || {};
        const country = state.me && state.me.country ? state.me.country : null;
        state.sectorScene.setData(sec, country, state.buildings);
        renderResourceBar(sec);
        if (state.selectedPlot != null) {
            renderPlotCard({ animate: false, resetScroll: !!o.resetScroll });
        }
    }

    async function refreshSectorSilent(force) {
        if (state.screen !== "sector") return;
        if (state.pollBusy && !force) return;
        const token = (state.pollToken || 0) + 1;
        state.pollToken = token;
        state.pollBusy = true;
        const seq = ++state.refreshSeq;
        try {
            const data = await api.getWorld(state.auth.initData);
            if (seq !== state.refreshSeq) return;
            applyView(data);
            if (state.screen === "sector") {
                const sec = activeSectorDetails();
                if (sec) applySectorData(sec);
            }
        } catch (err) {
            // тихое обновление: на экране остаются последние данные
        } finally {
            if (state.pollToken === token) state.pollBusy = false;
        }
    }

    function tickSectorClock() {
        if (state.screen !== "sector" || state.selectedPlot == null) return;
        if (els.plotCard.classList.contains("hidden")) return;
        const sec = activeSectorDetails();
        if (!sec) return;
        const entry = sec.plots && sec.plots[String(state.selectedPlot)];
        if (!entry || entry.status !== "building" || !Number.isFinite(entry.finishes_at)) return;
        const now = serverNow();
        const remaining = entry.finishes_at - now;
        const started = Number(entry.started_at) || now;
        const total = Math.max(1, entry.finishes_at - started);
        const pct = G.clamp((now - started) / total, 0, 1) * 100;
        const timeEl = els.plotBody.querySelector(".js-build-time");
        const fillEl = els.plotBody.querySelector(".js-build-fill");
        if (timeEl) timeEl.textContent = fmtCountdown(remaining);
        if (fillEl) fillEl.style.width = pct.toFixed(1) + "%";
        const doneKey = state.activeSectorKey + ":" + state.selectedPlot + ":" + entry.finishes_at;
        if (remaining <= 0 && state.buildDoneKey !== doneKey) {
            state.buildDoneKey = doneKey;
            refreshSectorSilent(true);
        }
    }

    function renderResourceBar(sector) {
        if (!sector) return;
        const res = sector.resources || {};
        const rates = (sector.rates && sector.rates.net) || {};
        const scrollLeft = els.resourceBar.scrollLeft;
        const chip = (icon, name, value, sub, subClass, color, title) =>
            '<span class="res-chip" title="' + esc(title) + '">' +
            '<span class="res-ico" style="--rc:' + color + '">' + Icons(icon, 14) + "</span>" +
            '<span class="res-text"><span class="res-top"><span class="res-name">' + esc(name) + "</span><b>" + esc(value) + "</b></span>" +
            (sub ? '<span class="res-sub ' + subClass + '">' + esc(sub) + "</span>" : "") +
            "</span></span>";
        const html = Game.RESOURCES.map((r) => {
            const rate = Number(rates[r.key]) || 0;
            let sub = "";
            let cls = "";
            if (Math.abs(rate) >= 0.005) {
                sub = fmtRate(rate) + "/ч";
                cls = rate > 0 ? "up" : "down";
            }
            return chip(r.icon, r.short, fmtAmount(res[r.key]), sub, cls, r.color, r.name);
        });
        const pop = sector.population || { current: 0, cap: 0 };
        let psub = "";
        let pcls = "";
        if (pop.starving) { psub = "голод"; pcls = "down"; }
        else if (pop.growth_minutes_left != null) { psub = "рост " + pop.growth_minutes_left + " мин"; pcls = "up"; }
        else if (pop.current >= pop.cap) { psub = "лимит"; pcls = "warn"; }
        html.push(chip("users", "население", pop.current + "/" + pop.cap, psub, pcls, "#f0c987", "Население: жители / лимит"));
        els.resourceBar.innerHTML = html.join("");
        els.resourceBar.scrollLeft = scrollLeft;
    }

    // ---------- Карточка участка ----------

    function statusPill(entry) {
        if (entry.state === "ok") return '<div class="plot-status ok"><i></i>Работает</div>';
        if (entry.state === "no_worker") return '<div class="plot-status warn"><i></i>Простаивает: нет работника</div>';
        if (entry.state === "starving") return '<div class="plot-status bad"><i></i>Остановлено: голод</div>';
        return '<div class="plot-status building"><i></i>Строится</div>';
    }

    function buildingFactsHtml(def, active) {
        const rows = [];
        Object.keys(def.produces || {}).forEach((key) => {
            const meta = resMeta(key);
            rows.push('<div class="pf-row' + (active ? "" : " off") + '"><span class="pf-ico" style="--pc:' + meta.color + '">' + Icons(meta.icon, 14) +
                "</span><span><b>" + esc(fmtRate(def.produces[key]) + " " + meta.gen + "/ч") + "</b></span></div>");
        });
        if (def.pop_cap) {
            rows.push('<div class="pf-row"><span class="pf-ico" style="--pc:#f0c987">' + Icons("users", 14) +
                "</span><span><b>+" + esc(String(def.pop_cap)) + " к лимиту жителей</b></span></div>");
        }
        Object.keys(def.upkeep || {}).forEach((key) => {
            const meta = resMeta(key);
            rows.push('<div class="pf-row' + (active ? "" : " off") + '"><span class="pf-ico" style="--pc:' + meta.color + '">' + Icons(meta.icon, 14) +
                "</span><span><b>" + esc(fmtRate(-Math.abs(def.upkeep[key])) + " " + meta.gen + "/ч") + '</b> <span class="pf-sub">— содержание</span></span></div>');
        });
        rows.push('<div class="pf-row"><span class="pf-ico" style="--pc:#9fb4c9">' + Icons("users", 14) + "</span><span>" +
            (def.workers > 0 ? "Нужно работников: <b>" + esc(String(def.workers)) + "</b>" : "Работники <b>не нужны</b>") + "</span></div>");
        return '<div class="plot-facts">' + rows.join("") + "</div>";
    }

    function demolishHtml(def, entry) {
        const refund = refundText(def.cost);
        if (!state.demolishAsk) {
            return '<div class="plot-danger"><button class="btn btn-danger-ghost" id="demolish-ask" type="button"' + (state.plotBusy ? " disabled" : "") + ">" +
                Icons("trash", 16) + "<span>Снести здание</span></button>" +
                '<div class="plot-danger-hint">Вернём ' + esc(refund) + " · 50 % стоимости</div></div>";
        }
        return '<div class="plot-danger confirm"><div class="pdc-text">Снести «' + esc(def.name) + "»? " +
            (entry.status !== "built" ? "Стройка отменится. " : "") +
            "Вернём: <b>" + esc(refund) + "</b> (50 %).</div>" +
            '<div class="pdc-actions"><button class="btn btn-ghost" id="demolish-cancel" type="button"' + (state.plotBusy ? " disabled" : "") + ">Отмена</button>" +
            '<button class="btn btn-danger" id="demolish-confirm" type="button"' + (state.plotBusy ? " disabled" : "") + ">" +
            (state.plotBusy ? '<span class="spinner"></span>Сносим…' : "Снести") + "</button></div></div>";
    }

    function buildOptionHtml(def, resources) {
        const lack = missingText(resources, def.cost);
        const sel = state.buildPick === def.id;
        return '<button type="button" class="build-opt' + (sel ? " selected" : "") + '" data-build="' + esc(def.id) +
            '" role="radio" aria-checked="' + (sel ? "true" : "false") + '"' + (lack ? " disabled" : "") + ">" +
            '<span class="build-ico" style="--bc:' + esc(def.color) + '">' + Icons(def.icon, 22) + "</span>" +
            '<span class="build-main"><span class="build-name">' + esc(def.name) + "</span>" +
            '<span class="build-eff">' + esc(effectText(def)) + "</span>" +
            '<span class="build-meta">' + esc(costText(def.cost) + " · " + def.time_sec + " с") + "</span>" +
            (lack ? '<span class="build-lack">Не хватает: ' + esc(lack) + "</span>" : "") +
            "</span>" +
            '<span class="build-radio" aria-hidden="true"></span></button>';
    }

    function emptyPlotBody(sec) {
        const list = catalogList();
        if (!list.length) {
            return '<div class="plot-hint warn"><span class="ph-ico">' + Icons("info", 15) +
                "</span><span>Не удалось загрузить список зданий. Обнови экран.</span></div>";
        }
        const rows = list.map((def) => buildOptionHtml(def, sec.resources || {})).join("");
        const pick = state.buildPick ? buildingDef(state.buildPick) : null;
        let lack = "";
        let line;
        if (!pick) {
            line = "Выбери здание из списка";
        } else {
            lack = missingText(sec.resources || {}, pick.cost);
            if (lack) line = '<span class="lack">Не хватает: ' + esc(lack) + "</span>";
            else line = "<b>" + esc(pick.name) + "</b> · " + esc(costText(pick.cost) + " · " + pick.time_sec + " с");
        }
        const can = !!pick && !lack && !state.plotBusy;
        return '<div class="build-list" role="radiogroup" aria-label="Здания">' + rows + "</div>" +
            '<div class="build-action"><div class="build-pick-line">' + line + "</div>" +
            '<button class="btn btn-primary btn-wide" id="build-submit" type="button"' + (can ? "" : " disabled") + ">" +
            (state.plotBusy ? '<span class="spinner"></span>Строим…' : "Построить") + "</button></div>";
    }

    function lockedPlotBody(sec, num) {
        const w = state.view && state.view.world;
        const econ = (w && w.economy) || {};
        const pop = sec.population || { cap: 0 };
        const exp = (econ.expansions || []).find((e) => Array.isArray(e.plots) && e.plots.indexOf(num) !== -1);
        if (!exp) {
            return '<div class="plot-unlock"><div class="pu-text">Участок откроется, когда вырастет лимит жителей сектора.</div></div>';
        }
        const cur = Number(pop.cap) || 0;
        const needHouses = Math.max(0, Math.ceil((exp.cap - cur) / 2));
        return '<div class="plot-unlock"><div class="pu-head">' + Icons("lock", 15) +
            "<span>Откроется при лимите жителей <b>" + esc(String(exp.cap)) + "</b></span></div>" +
            '<div class="pu-text">Сейчас лимит: ' + esc(String(cur)) + ". Каждый построенный дом добавляет +2 к лимиту" +
            (needHouses > 0 ? " — нужно ещё " + needHouses + " " + plural(needHouses, "дом", "дома", "домов") : "") + ".</div></div>";
    }

    function renderPlotCard(opts) {
        const o = opts || {};
        if (state.selectedPlot == null) return;
        const sec = activeSectorDetails();
        if (!sec) return;
        const num = state.selectedPlot;
        const entry = (sec.plots && sec.plots[String(num)]) || null;
        const open = Array.isArray(sec.open_plots) && sec.open_plots.indexOf(num) !== -1;
        const prevScroll = els.plotBody ? els.plotBody.scrollTop : 0;
        let kicker = "Участок №" + num;
        let title = "";
        let text = "";
        let note = "";
        let noteIcon = "info";
        let body = "";
        let cls = "plot-body";

        if (entry && entry.building === "capital") {
            kicker += " · центр сектора";
            title = "Столица";
            const w = state.view && state.view.world;
            const econ = (w && w.economy) || {};
            const capitalFood = econ.capital_food_per_hour != null ? econ.capital_food_per_hour : 5;
            const basePop = econ.base_pop != null ? econ.base_pop : 2;
            text = "Сердце государства: здесь стоит ратуша и живут первые жители. Столица всегда собирает провизию для страны и не требует работников.";
            body = '<div class="plot-facts">' +
                '<div class="pf-row"><span class="pf-ico" style="--pc:#8fe08f">' + Icons("food", 14) + "</span><span><b>" +
                esc(fmtRate(capitalFood) + " еды/ч") + '</b> <span class="pf-sub">— собирательство, работает даже при голоде</span></span></div>' +
                '<div class="pf-row"><span class="pf-ico" style="--pc:#f0c987">' + Icons("users", 14) + "</span><span>Базовое население: <b>" +
                esc(String(basePop)) + " жителя</b></span></div>" +
                '<div class="pf-row"><span class="pf-ico" style="--pc:#ffd76a">' + Icons("info", 14) + "</span><span>Каждый житель съедает <b>1 еду/ч</b></span></div>" +
                "</div>";
            note = "Столицу нельзя снести или перестроить.";
            noteIcon = "lock";
        } else if (!open) {
            title = "Под дымкой";
            text = "Участок внешнего кольца скрыт дымкой и ещё не открыт для застройки.";
            body = lockedPlotBody(sec, num);
            note = "Открытые участки не закрываются.";
            noteIcon = "lock";
        } else if (!entry) {
            kicker += " · свободен";
            title = "Свободный участок";
            text = "Выбери здание. Стоимость спишется сразу, а работать постройка начнёт после завершения стройки.";
            body = emptyPlotBody(sec);
            cls += " has-build-list";
        } else {
            const def = buildingDef(entry.building);
            if (!def) {
                title = "Постройка";
                text = "Не удалось загрузить описание здания. Обнови экран.";
            } else if (entry.status === "building") {
                kicker += " · строится";
                title = def.name;
                text = def.desc;
                const now = serverNow();
                const started = Number(entry.started_at) || now;
                const finishes = Number(entry.finishes_at) || now;
                const remaining = Math.max(0, finishes - now);
                const total = Math.max(1, finishes - started);
                const pct = G.clamp((now - started) / total, 0, 1) * 100;
                body = '<div class="build-progress"><div class="bp-row"><span class="bp-label">Осталось</span><b class="bp-time js-build-time">' +
                    esc(fmtCountdown(remaining)) + '</b></div><div class="bp-bar"><i class="js-build-fill" style="width:' + pct.toFixed(1) + '%"></i></div>' +
                    '<div class="bp-note">После завершения: ' + esc(effectText(def)) + ".</div></div>" +
                    buildingFactsHtml(def, true) + demolishHtml(def, entry);
            } else {
                kicker += " · построено";
                title = def.name;
                text = def.desc;
                const active = entry.state === "ok";
                body = statusPill(entry) + buildingFactsHtml(def, active);
                if (entry.state === "no_worker") {
                    body += '<div class="plot-hint warn"><span class="ph-ico">' + Icons("info", 15) +
                        "</span><span>Сейчас здание не производит: все жители заняты. Жители сами занимают рабочие места в порядке постройки — освободи работника или дождись нового жителя.</span></div>";
                } else if (entry.state === "starving") {
                    body += '<div class="plot-hint bad"><span class="ph-ico">' + Icons("info", 15) +
                        "</span><span>Жители голодают — обычные здания остановлены. Столица продолжает собирать провизию; когда еды хватит на всех, работа возобновится.</span></div>";
                }
                body += demolishHtml(def, entry);
            }
        }

        els.plotKicker.textContent = kicker;
        els.plotTitle.textContent = title;
        els.plotText.textContent = text;
        els.plotBody.className = cls;
        els.plotBody.innerHTML = body;
        if (note) {
            els.plotNote.innerHTML = '<span class="pn-ico">' + Icons(noteIcon, 15) + "</span><span>" + esc(note) + "</span>";
            els.plotNote.classList.remove("hidden");
        } else {
            els.plotNote.innerHTML = "";
            els.plotNote.classList.add("hidden");
        }
        if (o.animate) {
            els.plotCard.style.animation = "none";
            void els.plotCard.offsetWidth;
            els.plotCard.style.animation = "";
        }
        els.plotBody.scrollTop = o.animate || o.resetScroll ? 0 : prevScroll;
    }

    function handlePlotTap(info) {
        if (!info) return;
        if (state.selectedPlot !== info.num) {
            state.buildPick = null;
            state.demolishAsk = false;
            state.buildDoneKey = null;
        }
        state.selectedPlot = info.num;
        state.sectorScene.setSelected(info.num);
        els.zoomControls.classList.add("hidden");
        els.plotCard.classList.remove("hidden");
        renderPlotCard({ animate: true });
        syncBackButton();
    }

    function clearPlotSelection() {
        state.selectedPlot = null;
        state.buildPick = null;
        state.demolishAsk = false;
        state.buildDoneKey = null;
        if (state.sectorScene) state.sectorScene.setSelected(null);
        if (els.plotCard) els.plotCard.classList.add("hidden");
        if (els.zoomControls && state.screen === "sector") els.zoomControls.classList.remove("hidden");
        syncBackButton();
    }

    function handleSectorBgTap() {
        if (state.selectedPlot != null) clearPlotSelection();
    }

    function onBuildPick(id) {
        if (state.plotBusy) return;
        if (!buildingDef(id)) return;
        state.buildPick = id;
        state.demolishAsk = false;
        renderPlotCard({ animate: false });
    }

    async function submitBuild() {
        if (state.plotBusy) return;
        const sec = activeSectorDetails();
        const plot = state.selectedPlot;
        const id = state.buildPick;
        const def = id ? buildingDef(id) : null;
        if (!sec || plot == null || !def) return;
        state.plotBusy = true;
        state.refreshSeq += 1;
        renderPlotCard({ animate: false });
        let res;
        try {
            res = await api.build(state.auth.initData, { q: sec.q, r: sec.r, plot: plot, building: id });
        } catch (err) {
            state.plotBusy = false;
            toast((err && err.message) || "Не удалось начать стройку. Попробуй ещё раз.", "error");
            if (state.screen === "sector" && state.selectedPlot === plot) renderPlotCard({ animate: false });
            if (err && err.status && err.status !== 401 && err.status !== 500) refreshSectorSilent();
            return;
        }
        applyView(res);
        state.plotBusy = false;
        state.buildPick = null;
        state.demolishAsk = false;
        state.buildDoneKey = null;
        applySectorData(activeSectorDetails(), { resetScroll: true });
        toast("Стройка начата: «" + def.name + "».", "success");
    }

    async function submitDemolish() {
        if (state.plotBusy) return;
        const sec = activeSectorDetails();
        const plot = state.selectedPlot;
        if (!sec || plot == null) return;
        const entry = sec.plots && sec.plots[String(plot)];
        if (!entry || entry.building === "capital") return;
        const def = buildingDef(entry.building);
        state.plotBusy = true;
        state.refreshSeq += 1;
        renderPlotCard({ animate: false });
        let res;
        try {
            res = await api.demolish(state.auth.initData, { q: sec.q, r: sec.r, plot: plot });
        } catch (err) {
            state.plotBusy = false;
            toast((err && err.message) || "Не удалось снести здание. Попробуй ещё раз.", "error");
            if (state.screen === "sector" && state.selectedPlot === plot) renderPlotCard({ animate: false });
            if (err && err.status && err.status !== 401 && err.status !== 500) refreshSectorSilent();
            return;
        }
        applyView(res);
        state.plotBusy = false;
        state.demolishAsk = false;
        state.buildPick = null;
        state.buildDoneKey = null;
        applySectorData(activeSectorDetails(), { resetScroll: true });
        const refund = res && res.refund && Object.keys(res.refund).length ? costText(res.refund) : "без возврата";
        toast("Снесено: «" + (def ? def.name : "Здание") + "». Возврат: " + refund + ".", "success");
    }

    function goWorld() {
        if (state.screen !== "sector") return;
        showWorld({ focus: "me" });
    }

    // ---------- Шторки и карточки ----------

    function showOverlay() {
        clearTimeout(state.toastTimer);
        els.toast.className = "toast";
        els.overlay.classList.remove("hidden");
        els.sheetScroll.scrollTop = 0;
    }

    function closeSheet() {
        if (!state.sheet) return;
        const kind = state.sheet.type;
        state.sheet = null;
        state.foundDraft = null;
        state.founding = false;
        if (kind === "biome") state.pendingFree = null;
        els.overlay.classList.add("hidden");
        els.sheetBody.innerHTML = "";
        syncBackButton();
    }

    function openBiomeSheet() {
        state.sheet = { type: "biome", selected: state.onboardingBiome || null };
        els.sheet.dataset.kind = "biome";
        renderBiomeSheet();
        showOverlay();
        syncBackButton();
    }

    function renderBiomeSheet() {
        const sel = state.sheet && state.sheet.selected;
        const b = sel ? Game.BIOME_BY_KEY[sel] : null;
        const keepScroll = els.sheetScroll.scrollTop;
        const options = Game.BIOMES.map((bio) =>
            '<button type="button" class="biome-opt' + (sel === bio.key ? " selected" : "") + '" data-biome="' + bio.key +
            '" role="radio" aria-checked="' + (sel === bio.key ? "true" : "false") + '">' +
            '<span class="biome-thumb"><img src="assets/world/' + bio.key + '.webp" alt=""></span>' +
            '<span class="biome-info"><span class="biome-name">' + bio.name + '</span><span class="biome-tag">' + bio.tag + "</span></span>" +
            '<span class="radio-ring" aria-hidden="true"></span></button>'
        ).join("");
        const detail = b
            ? '<div class="biome-detail">' +
              '<div class="bd-row"><span class="bd-sign plus">+</span><span>' + b.plus + "</span></div>" +
              '<div class="bd-row"><span class="bd-sign minus">−</span><span>' + b.minus + "</span></div></div>"
            : '<div class="biome-hint">Коснись биома, чтобы увидеть его сильные и слабые стороны.</div>';
        els.sheetBody.innerHTML =
            '<div class="sheet-head">' +
            '<div class="sheet-kicker">Первый шаг</div>' +
            '<h2 class="sheet-title">Выбери биом земли</h2>' +
            '<p class="sheet-text">Он определит природу твоей страны: урожаи, стройку и сильные стороны армии.</p></div>' +
            '<div class="biome-list" role="radiogroup" aria-label="Биом">' + options + "</div>" +
            detail +
            '<div class="sheet-actions"><button class="btn btn-primary btn-wide" id="biome-confirm" type="button"' + (sel ? "" : " disabled") + ">" +
            (sel ? "Дальше: выбрать место на карте" : "Сначала выбери биом") + "</button></div>";
        els.sheetScroll.scrollTop = keepScroll;
    }

    function onBiomeSelect(key) {
        if (!state.sheet || state.sheet.type !== "biome" || !Game.BIOME_BY_KEY[key]) return;
        state.sheet.selected = key;
        renderBiomeSheet();
        Game.Assets.ensureSector(key);
    }

    function confirmBiome() {
        if (!state.sheet || state.sheet.type !== "biome" || !state.sheet.selected) return;
        const sel = state.sheet.selected;
        state.onboardingBiome = sel;
        const pending = state.pendingFree;
        state.pendingFree = null;
        closeSheet();
        updateWorldChrome();
        Game.Assets.ensureSector(sel);
        if (pending) {
            openFoundSheet(pending.q, pending.r);
        } else {
            toast("Биом «" + Game.BIOME_BY_KEY[sel].name + "» выбран. Коснись золотого гекса на карте.");
        }
    }

    function openFoundSheet(q, r) {
        const biomeKey = state.onboardingBiome;
        if (!biomeKey) {
            state.pendingFree = { q, r };
            openBiomeSheet();
            return;
        }
        const palette = paletteColors();
        const used = new Set((state.view.countries || []).map((c) => String(c.color).toLowerCase()));
        const color = palette.find((c) => !used.has(c.toLowerCase())) || palette[0];
        state.foundDraft = { q, r, biome: biomeKey, name: "", color };
        state.sheet = { type: "found", dismissible: true };
        els.sheet.dataset.kind = "found";
        const biome = Game.BIOME_BY_KEY[biomeKey];
        const swatches = palette.map((hex) =>
            '<button type="button" class="color-dot' + (hex === color ? " selected" : "") + '" style="--c:' + hex +
            '" data-color="' + hex + '" role="radio" aria-checked="' + (hex === color ? "true" : "false") +
            '" aria-label="' + esc(Game.colorName(hex)) + '" title="' + esc(Game.colorName(hex)) + '"></button>'
        ).join("");
        els.sheetBody.innerHTML =
            '<div class="sheet-head">' +
            '<div class="sheet-kicker">Шаг 2 из 2 · Гекс ' + G.formatCoords(q, r) + "</div>" +
            '<h2 class="sheet-title">Основание государства</h2></div>' +
            '<div class="found-preview" id="found-preview" style="--c:' + color + '">' +
            '<div class="found-flag">' + Icons("flag", 22) + "</div>" +
            '<div class="found-titles"><div class="found-name placeholder" id="found-preview-name">Название страны</div>' +
            '<div class="found-sub">' + (biome ? biome.name + " · " + biome.tag : "") + "</div></div></div>" +
            '<label class="field-label" for="country-name">Название страны</label>' +
            '<input class="text-input" id="country-name" type="text" maxlength="24" placeholder="Например, Аркадия" ' +
            'autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done">' +
            '<div class="field-hint">2–24 символа: буквы, цифры, пробел, дефис.</div>' +
            '<div class="field-label">Цвет державы</div>' +
            '<div class="color-row" role="radiogroup" aria-label="Цвет державы">' + swatches + "</div>" +
            '<div class="form-error hidden" id="found-error" role="alert"></div>' +
            '<div class="sheet-actions"><button class="btn btn-ghost" id="found-back" type="button">Назад</button>' +
            '<button class="btn btn-primary" id="found-submit" type="button">Основать государство</button></div>';
        showOverlay();
        Game.Assets.ensureSector(biomeKey);
        syncBackButton();
    }

    function hideFoundError() {
        const el = $("found-error");
        if (el) el.classList.add("hidden");
    }

    function showFoundError(msg) {
        const el = $("found-error");
        if (!el) return;
        el.textContent = msg;
        el.classList.remove("hidden");
        try { el.scrollIntoView({ block: "nearest" }); } catch (err) { /* ignore */ }
    }

    function onFoundInput(value) {
        if (!state.foundDraft) return;
        state.foundDraft.name = value;
        const el = $("found-preview-name");
        if (el) {
            const t = value.trim();
            el.textContent = t || "Название страны";
            el.classList.toggle("placeholder", !t);
        }
        hideFoundError();
    }

    function onColorSelect(hex) {
        if (!state.foundDraft || !/^#[0-9a-f]{6}$/i.test(hex)) return;
        state.foundDraft.color = hex;
        const preview = $("found-preview");
        if (preview) preview.style.setProperty("--c", hex);
        els.sheetBody.querySelectorAll(".color-dot").forEach((el) => {
            const on = el.getAttribute("data-color") === hex;
            el.classList.toggle("selected", on);
            el.setAttribute("aria-checked", on ? "true" : "false");
        });
    }

    const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} '\-’]*$/u;

    async function submitFound() {
        if (!state.foundDraft || state.founding) return;
        const input = $("country-name");
        if (input) state.foundDraft.name = input.value;
        const name = state.foundDraft.name.replace(/\s+/g, " ").trim();
        if (name.length < 2) return showFoundError("Название слишком короткое (минимум 2 символа).");
        if (name.length > 24) return showFoundError("Название слишком длинное (максимум 24 символа).");
        if (!NAME_RE.test(name)) return showFoundError("В названии допустимы буквы, цифры, пробел и дефис.");

        state.founding = true;
        const btn = $("found-submit");
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<span class="spinner"></span>Основываем государство…';
        }
        const draft = state.foundDraft;
        try {
            const res = await api.found(state.auth.initData, {
                q: draft.q, r: draft.r, name, biome: draft.biome, color: draft.color,
            });
            state.founding = false;
            applyView(res);
            state.onboardingBiome = null;
            state.pendingFree = null;
            state.refreshSeq += 1;
            const found = res.me && res.me.sectors
                ? res.me.sectors.find((s) => s.q === draft.q && s.r === draft.r)
                : null;
            closeSheet();
            if (found) openSector(found, { first: true });
            else showWorld({ focus: "me" });
            toast("Государство «" + res.country.name + "» основано!", "success");
        } catch (err) {
            state.founding = false;
            if (state.sheet && state.sheet.type === "found") {
                const b = $("found-submit");
                if (b) {
                    b.disabled = false;
                    b.textContent = "Основать государство";
                }
                showFoundError((err && err.message) || "Не удалось основать государство. Попробуй ещё раз.");
            }
            if (err && (err.status === 409 || err.status === 400)) refreshWorldSilent();
        }
    }

    function openInfoSheet(o) {
        const rows = Array.isArray(o.rows) && o.rows.length
            ? '<div class="info-rows">' + o.rows.map((r) =>
                '<div class="info-row"><span class="k">' + esc(r[0]) + '</span><span class="v">' + esc(r[1]) + "</span></div>"
            ).join("") + "</div>"
            : "";
        const style = o.color ? ' style="--c:' + esc(o.color) + '"' : "";
        els.sheet.dataset.kind = "info";
        els.sheetBody.innerHTML =
            '<div class="sheet-head">' +
            (o.icon ? '<div class="info-emblem ' + (o.emblemClass || "") + '"' + style + ">" + Icons(o.icon, 26) + "</div>" : "") +
            '<div class="sheet-kicker">' + esc(o.kicker || "") + "</div>" +
            '<h2 class="sheet-title">' + esc(o.title || "") + "</h2>" +
            (o.text ? '<p class="sheet-text">' + esc(o.text) + "</p>" : "") + "</div>" +
            rows +
            (o.note ? '<div class="info-note ' + (o.noteClass || "") + '">' + esc(o.note) + "</div>" : "") +
            '<div class="sheet-actions"><button class="btn btn-primary btn-wide" data-action="close" type="button">' +
            esc(o.buttonLabel || "Понятно") + "</button></div>";
        state.sheet = { type: "info", dismissible: true };
        showOverlay();
        syncBackButton();
    }

    function openHeartSheet() {
        openInfoSheet({
            kicker: "Нейтральная земля",
            title: "Сердце мира",
            icon: "market",
            text: "Центр карты и общий дом для всех правителей. Здесь нейтральные купцы всегда готовы к сделке: курс невыгодный, зато торговля доступна каждому.",
            rows: [["Статус", "Нейтральная земля"], ["Рынок", "Нейтральные купцы"]],
            note: "Рынок купцов откроется на следующем этапе игры.",
        });
    }

    function openNeighborSheet(sector) {
        const owner = sector.owner || {};
        const biome = Game.BIOME_BY_KEY[sector.biome];
        const country = (state.view.countries || []).find((c) => c.id === owner.id) || {};
        const rows = [];
        if (country.ruler) rows.push(["Правитель", country.ruler]);
        rows.push(["Биом", biome ? biome.name : sector.biome]);
        rows.push(["Сектор", G.formatCoords(sector.q, sector.r)]);
        const founded = formatDate(sector.founded_at);
        if (founded) rows.push(["Основана", founded]);
        openInfoSheet({
            kicker: "Сосед под туманом",
            title: owner.name || "Чужая страна",
            icon: "flag",
            emblemClass: "country",
            color: owner.color || "#8a9bb0",
            text: "Чужая земля под туманом. Её жители не раскрывают своих тайн.",
            rows,
            note: "Туман рассеивается только над землями, которыми владеешь ты. Дипломатия, торговля и войны появятся на следующих этапах.",
            noteClass: "fog",
        });
    }

    function openPreviewSheet() {
        openInfoSheet({
            kicker: "Предпросмотр",
            title: "Игра доступна в Telegram",
            icon: "info",
            emblemClass: "fog",
            text: "Открой бота игры в Telegram и нажми кнопку «Играть» — Mini-App запустится с данными твоего аккаунта. Здесь можно осмотреть мир, но основать государство нельзя.",
            note: "Сейчас открыт режим просмотра без входа.",
            noteClass: "fog",
        });
    }

    // ---------- События интерфейса ----------

    function bindUi() {
        els.btnRetry.addEventListener("click", () => {
            els.btnRetry.disabled = true;
            state.auth = resolveAuth();
            loadInitial();
        });
        els.btnHome.addEventListener("click", () => {
            if (state.screen === "world") state.worldScene.home();
            else if (state.screen === "sector") {
                clearPlotSelection();
                state.sectorScene.home();
            }
        });
        els.btnZoomIn.addEventListener("click", () => zoomActive(1.3));
        els.btnZoomOut.addEventListener("click", () => zoomActive(1 / 1.3));
        els.worldBanner.addEventListener("click", () => {
            if (state.auth.source === "anonymous") {
                openPreviewSheet();
            } else if (!(state.me && state.me.country)) {
                openBiomeSheet();
            }
        });
        els.btnEnter.addEventListener("click", () => {
            const details = homeSectorDetails();
            if (details) openSector(details);
            else toast("У тебя пока нет секторов.", "error");
        });
        els.btnToWorld.addEventListener("click", goWorld);
        els.plotClose.addEventListener("click", clearPlotSelection);
        els.plotCard.addEventListener("click", (e) => {
            const t = e.target;
            if (!t || typeof t.closest !== "function") return;
            const opt = t.closest("[data-build]");
            if (opt) {
                if (!opt.disabled) onBuildPick(opt.getAttribute("data-build"));
                return;
            }
            if (t.closest("#build-submit")) { submitBuild(); return; }
            if (t.closest("#demolish-ask")) {
                if (!state.plotBusy) { state.demolishAsk = true; renderPlotCard({ animate: false }); }
                return;
            }
            if (t.closest("#demolish-cancel")) {
                if (!state.plotBusy) { state.demolishAsk = false; renderPlotCard({ animate: false }); }
                return;
            }
            if (t.closest("#demolish-confirm")) { submitDemolish(); return; }
        });

        els.sheetClose.addEventListener("click", () => closeSheet());
        els.overlay.addEventListener("click", (e) => {
            if (e.target === els.overlay && state.sheet && state.sheet.dismissible !== false) closeSheet();
        });
        els.sheetBody.addEventListener("click", (e) => {
            const t = e.target;
            if (!t || typeof t.closest !== "function") return;
            const bio = t.closest("[data-biome]");
            if (bio) { onBiomeSelect(bio.getAttribute("data-biome")); return; }
            const col = t.closest("[data-color]");
            if (col) { onColorSelect(col.getAttribute("data-color")); return; }
            if (t.closest("#biome-confirm")) { confirmBiome(); return; }
            if (t.closest("#found-submit")) { submitFound(); return; }
            if (t.closest("#found-back")) { closeSheet(); return; }
            const act = t.closest("[data-action]");
            if (act && act.getAttribute("data-action") === "close") closeSheet();
        });
        els.sheetBody.addEventListener("input", (e) => {
            if (e.target && e.target.id === "country-name") onFoundInput(e.target.value);
        });
        els.sheetBody.addEventListener("keydown", (e) => {
            if (e.target && e.target.id === "country-name" && e.key === "Enter") {
                e.preventDefault();
                submitFound();
            }
        });

        root.addEventListener("resize", resizeCanvas);
        if (root.visualViewport) root.visualViewport.addEventListener("resize", resizeCanvas);
        document.addEventListener("visibilitychange", () => {
            if (document.hidden) return;
            if (state.screen === "world") refreshWorldSilent();
            else if (state.screen === "sector") refreshSectorSilent();
        });
    }

    function zoomActive(factor) {
        if (state.screen === "world") state.worldScene.zoomBy(factor);
        else if (state.screen === "sector") state.sectorScene.zoomBy(factor);
    }

    function resizeCanvas() {
        const vw = Math.max(300, root.innerWidth || 390);
        const vh = Math.max(420, root.innerHeight || 780);
        const dpr = Math.min(2.5, root.devicePixelRatio || 1);
        const needW = Math.round(vw * dpr);
        if (state.vw === vw && state.vh === vh && state.dpr === dpr && els.canvas.width === needW) return;
        state.vw = vw;
        state.vh = vh;
        state.dpr = dpr;
        els.canvas.width = needW;
        els.canvas.height = Math.round(vh * dpr);
        if (state.worldScene) state.worldScene.resize(vw, vh);
        if (state.sectorScene) state.sectorScene.resize(vw, vh);
    }

    function frame(now) {
        root.requestAnimationFrame(frame);
        if (state.screen !== "world" && state.screen !== "sector") return;
        if (!state.ctx) return;
        state.ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
        const scene = state.screen === "world" ? state.worldScene : state.sectorScene;
        if (scene) scene.render(state.ctx, state.vw, state.vh, now);
    }

    function collectEls() {
        els = {
            canvas: $("scene"),
            screenLoading: $("screen-loading"),
            loadingSub: $("loading-sub"),
            screenError: $("screen-error"),
            errorTitle: $("error-title"),
            errorText: $("error-text"),
            errorIcon: $("error-icon"),
            btnRetry: $("btn-retry"),
            hud: $("hud"),
            hudEmblem: $("hud-emblem"),
            hudTitle: $("hud-title"),
            hudSub: $("hud-sub"),
            btnHome: $("btn-home"),
            zoomControls: $("zoom-controls"),
            btnZoomIn: $("btn-zoom-in"),
            btnZoomOut: $("btn-zoom-out"),
            worldUi: $("world-ui"),
            worldBanner: $("world-banner"),
            bannerIco: $("banner-ico"),
            bannerText: $("banner-text"),
            bannerArrow: $("banner-arrow"),
            worldLegend: $("world-legend"),
            btnEnter: $("btn-enter-sector"),
            sectorUi: $("sector-ui"),
            btnToWorld: $("btn-to-world"),
            resourceBar: $("resource-bar"),
            plotCard: $("plot-card"),
            plotKicker: $("plot-kicker"),
            plotTitle: $("plot-title"),
            plotText: $("plot-text"),
            plotBody: $("plot-body"),
            plotNote: $("plot-note"),
            plotClose: $("plot-close"),
            overlay: $("overlay"),
            sheet: $("sheet"),
            sheetScroll: $("sheet-scroll"),
            sheetBody: $("sheet-body"),
            sheetClose: $("sheet-close"),
            toast: $("toast"),
        };
    }

    function boot() {
        collectEls();
        Game.app = state; // отладочная ссылка на состояние (используется при тестировании)
        state.ctx = els.canvas.getContext("2d");
        state.tg = initTelegram();
        state.auth = resolveAuth();
        els.errorIcon.innerHTML = Icons("compass", 30);

        state.worldScene = Game.createWorldScene({
            onWorldTap: handleWorldTap,
        });
        state.sectorScene = Game.createSectorScene({
            onSectorPlotTap: handlePlotTap,
            onSectorBackgroundTap: handleSectorBgTap,
        });
        state.sectorScene.setClock(serverNow);

        Game.attachControls(els.canvas, () => {
            if (state.screen === "world") return state.worldScene;
            if (state.screen === "sector") return state.sectorScene;
            return null;
        });

        bindUi();
        resizeCanvas();
        root.requestAnimationFrame(frame);
        loadInitial();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot);
    } else {
        boot();
    }
})(window);
