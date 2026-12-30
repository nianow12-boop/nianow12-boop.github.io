// Камера 2D: панорама, зум вокруг точки, плавные переходы (glide).
(function (root) {
    "use strict";
    const Game = (root.Game = root.Game || {});
    const clamp = Game.geo.clamp;

    class Camera {
        constructor() {
            this.x = 0;
            this.y = 0;
            this.zoom = 0.1;
            this.minZoom = 0.02;
            this.maxZoom = 0.9;
            this.tween = null;
            this.clampFn = null;
            this.onChange = null;
        }

        setBounds(minZoom, maxZoom) {
            this.minZoom = minZoom;
            this.maxZoom = Math.max(minZoom, maxZoom);
        }

        clamp() {
            this.zoom = clamp(this.zoom, this.minZoom, this.maxZoom);
            if (this.clampFn) this.clampFn(this);
        }

        stop() {
            this.tween = null;
        }

        set(x, y, zoom) {
            this.stop();
            this.x = x;
            this.y = y;
            this.zoom = clamp(zoom, this.minZoom, this.maxZoom);
            this.clamp();
        }

        worldToScreen(wx, wy, vw, vh) {
            return {
                x: (wx - this.x) * this.zoom + vw / 2,
                y: (wy - this.y) * this.zoom + vh / 2,
            };
        }

        screenToWorld(sx, sy, vw, vh) {
            return {
                x: (sx - vw / 2) / this.zoom + this.x,
                y: (sy - vh / 2) / this.zoom + this.y,
            };
        }

        panBy(dx, dy) {
            this.stop();
            this.x -= dx / this.zoom;
            this.y -= dy / this.zoom;
            this.clamp();
        }

        // Масштабирует так, чтобы точка под пальцем/курсором осталась на месте.
        zoomAt(sx, sy, factor, vw, vh) {
            this.stop();
            const before = this.screenToWorld(sx, sy, vw, vh);
            const z = clamp(this.zoom * factor, this.minZoom, this.maxZoom);
            if (z === this.zoom) return;
            this.zoom = z;
            const after = this.screenToWorld(sx, sy, vw, vh);
            this.x += before.x - after.x;
            this.y += before.y - after.y;
            this.clamp();
        }

        glideTo(x, y, zoom, duration) {
            const ez = clamp(zoom, this.minZoom, this.maxZoom);
            const dur = duration == null ? 460 : duration;
            if (dur <= 0) {
                this.set(x, y, ez);
                return;
            }
            this.tween = {
                sx: this.x, sy: this.y, sz: this.zoom,
                ex: x, ey: y, ez,
                t0: performance.now(), dur,
            };
        }

        // Возвращает true, пока идёт анимация.
        update(now) {
            const tw = this.tween;
            if (!tw) return false;
            const t = Math.min(1, Math.max(0, (now - tw.t0) / tw.dur));
            const e = 1 - Math.pow(1 - t, 3);
            this.x = tw.sx + (tw.ex - tw.sx) * e;
            this.y = tw.sy + (tw.ey - tw.sy) * e;
            this.zoom = Math.exp(Math.log(tw.sz) + (Math.log(tw.ez) - Math.log(tw.sz)) * e);
            if (t >= 1) {
                this.tween = null;
                this.x = tw.ex;
                this.y = tw.ey;
                this.zoom = tw.ez;
                this.clamp();
                return false;
            }
            return true;
        }
    }

    Game.Camera = Camera;
})(typeof window !== "undefined" ? window : globalThis);
