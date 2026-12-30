// Управление камерой: панорама пальцем/мышью, щипок, колесо, тапы.
(function (root) {
    "use strict";
    const Game = (root.Game = root.Game || {});
    const clamp = Game.geo.clamp;

    Game.attachControls = function (canvas, getScene) {
        const pointers = new Map();
        let tapInfo = null;
        let pinch = null;

        function local(e) {
            const r = canvas.getBoundingClientRect();
            return { x: e.clientX - r.left, y: e.clientY - r.top };
        }
        function dims() {
            return { vw: canvas.clientWidth || root.innerWidth, vh: canvas.clientHeight || root.innerHeight };
        }
        function list() {
            const arr = [];
            pointers.forEach((p) => arr.push(p));
            return arr;
        }
        function makePinch() {
            const a = list();
            if (a.length < 2) return null;
            return {
                dist: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y),
                mx: (a[0].x + a[1].x) / 2,
                my: (a[0].y + a[1].y) / 2,
            };
        }
        function keepPan(id) {
            const p = pointers.get(id);
            pinch = null;
            tapInfo = p ? { id, x: p.x, y: p.y, t: 0, moved: true } : null;
        }

        canvas.addEventListener("pointerdown", (e) => {
            if (e.pointerType === "mouse" && e.button !== 0) return;
            const scene = getScene();
            if (!scene) return;
            const p = local(e);
            pointers.set(e.pointerId, p);
            try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            scene.camera.stop();
            if (pointers.size === 1) {
                tapInfo = { id: e.pointerId, x: p.x, y: p.y, t: performance.now(), moved: false };
                canvas.classList.add("dragging");
            } else {
                tapInfo = null;
                pinch = makePinch();
            }
        });

        canvas.addEventListener("pointermove", (e) => {
            if (!pointers.has(e.pointerId)) return;
            const scene = getScene();
            if (!scene) return;
            const p = local(e);
            const prev = pointers.get(e.pointerId);
            pointers.set(e.pointerId, p);
            const d = dims();
            if (pointers.size === 1 && tapInfo && tapInfo.id === e.pointerId) {
                if (!tapInfo.moved && Math.hypot(p.x - tapInfo.x, p.y - tapInfo.y) > 7) tapInfo.moved = true;
                if (tapInfo.moved) scene.camera.panBy(p.x - prev.x, p.y - prev.y);
            } else if (pointers.size >= 2) {
                const cur = makePinch();
                if (cur && pinch && pinch.dist > 0 && cur.dist > 0) {
                    scene.camera.zoomAt(cur.mx, cur.my, cur.dist / pinch.dist, d.vw, d.vh);
                    scene.camera.panBy(cur.mx - pinch.mx, cur.my - pinch.my);
                }
                pinch = cur;
            }
        });

        function release(e, allowTap) {
            if (!pointers.has(e.pointerId)) return;
            const p = local(e);
            pointers.delete(e.pointerId);
            try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            const scene = getScene();
            if (pointers.size === 0) {
                canvas.classList.remove("dragging");
                const info = tapInfo;
                tapInfo = null;
                pinch = null;
                if (allowTap && info && info.id === e.pointerId && !info.moved && scene) {
                    if (performance.now() - info.t < 650) scene.onTap(p.x, p.y);
                }
            } else if (pointers.size === 1) {
                keepPan(Array.from(pointers.keys())[0]);
            } else {
                pinch = makePinch();
                tapInfo = null;
            }
        }

        canvas.addEventListener("pointerup", (e) => release(e, true));
        canvas.addEventListener("pointercancel", (e) => release(e, false));
        canvas.addEventListener("lostpointercapture", (e) => release(e, false));

        canvas.addEventListener("wheel", (e) => {
            e.preventDefault();
            const scene = getScene();
            if (!scene) return;
            const p = local(e);
            const d = dims();
            const raw = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
            const dy = clamp(raw, -140, 140);
            const factor = Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0016));
            scene.camera.stop();
            scene.camera.zoomAt(p.x, p.y, factor, d.vw, d.vh);
        }, { passive: false });

        canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    };
})(typeof window !== "undefined" ? window : globalThis);
