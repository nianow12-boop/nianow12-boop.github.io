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
            state.view = data;
            state.me = data.me || (state.auth.source === "anonymous" ? null : state.me);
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
        state.sectorScene.enter(details, me.country, { vw: state.vw, vh: state.vh });
        Game.Assets.ensureSector(details.biome);
        syncBackButton();
        void opts;
    }

    function renderResourceBar(sector) {
        const res = sector.resources || {};
        const chip = (icon, short, title, value, color) =>
            '<span class="res-chip" title="' + esc(title) + '">' +
            '<span class="res-ico" style="--rc:' + color + '">' + Icons(icon, 14) + "</span>" +
            '<span class="res-name">' + esc(short) + "</span><b>" + esc(Number(value || 0).toLocaleString("ru-RU")) + "</b></span>";
        const html = Game.RESOURCES.map((r) => chip(r.icon, r.short, r.name, res[r.key], r.color));
        html.push(chip("users", "население", "Население", sector.population, "#f0c987"));
        els.resourceBar.innerHTML = html.join("");
    }

    function handlePlotTap(info) {
        state.selectedPlot = info.num;
        state.sectorScene.setSelected(info.num);
        const isCapital = info.num === Game.CAPITAL_PLOT && info.building === "capital";
        let kicker = "Участок №" + info.num;
        let title;
        let text;
        let note;
        let noteIcon = "info";
        if (isCapital) {
            title = "Столица";
            text = "Сердце твоего государства. Здесь стоит ратуша и живёт базовое население — с него начинается развитие сектора.";
            note = "Строительство и улучшения появятся на следующем этапе игры.";
        } else if (info.open) {
            title = "Свободный участок";
            text = "Открытая земля для застройки. Каждый участок вмещает одно здание.";
            note = "Выбор и постройка зданий — следующий этап игры.";
        } else {
            title = "Под дымкой";
            noteIcon = "lock";
            text = "Участок внешнего кольца. Сейчас он скрыт лёгкой дымкой и ещё не открыт для застройки.";
            note = "Участки открываются по мере роста и развития страны (правила ещё в разработке).";
        }
        els.plotKicker.textContent = kicker;
        els.plotTitle.textContent = title;
        els.plotText.textContent = text;
        els.plotNote.innerHTML = '<span class="pn-ico">' + Icons(noteIcon, 15) + "</span><span>" + esc(note) + "</span>";
        els.plotNote.classList.remove("hidden");
        els.zoomControls.classList.add("hidden");
        els.plotCard.classList.remove("hidden");
        els.plotCard.style.animation = "none";
        void els.plotCard.offsetWidth;
        els.plotCard.style.animation = "";
        syncBackButton();
    }

    function clearPlotSelection() {
        state.selectedPlot = null;
        if (state.sectorScene) state.sectorScene.setSelected(null);
        if (els.plotCard) els.plotCard.classList.add("hidden");
        if (els.zoomControls && state.screen === "sector") els.zoomControls.classList.remove("hidden");
        syncBackButton();
    }

    function handleSectorBgTap() {
        if (state.selectedPlot != null) clearPlotSelection();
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
            if (!document.hidden && state.screen === "world") refreshWorldSilent();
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
