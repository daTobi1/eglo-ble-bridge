/* HA Satelliten – pinch-zoom-card: umschließt eine Karte (z. B. einen Grundriss) und lässt mit
 * zwei Fingern (oder Strg+Mausrad) zoomen und vergrößert mit einem Finger verschieben.
 * Tippen auf die innere Karte funktioniert weiter; ein Tippen nach dem Verschieben wird verschluckt.
 * Konfiguration: { type: custom:pinch-zoom-card, max_zoom: 4, card: {...} }
 */
class PinchZoomCard extends HTMLElement {
  setConfig(config) {
    if (!config || !config.card) throw new Error("pinch-zoom-card: 'card' fehlt");
    this._config = { max_zoom: 4, ...config };
    this._s = 1; this._x = 0; this._y = 0;
    this._pointers = new Map();
    this._build();
  }

  async _build() {
    if (!this._root) {
      this._root = this.attachShadow({ mode: "open" });
      this._root.innerHTML = `
        <style>
          :host { display: block; }
          .vp { position: relative; overflow: hidden; touch-action: none; border-radius: var(--ha-card-border-radius, 12px); }
          .content { transform-origin: 0 0; will-change: transform; }
          .reset { position: absolute; right: 8px; top: 8px; z-index: 5; display: none;
                   width: 40px; height: 40px; border-radius: 50%; border: none; cursor: pointer;
                   background: rgba(17,19,26,.8); color: #e6e9f5; font-size: 22px; line-height: 40px; padding: 0; }
          .vp.zoomed .reset { display: block; }
        </style>
        <div class="vp"><div class="content"></div><button class="reset" title="Zoom zurücksetzen">⤢</button></div>`;
      this._vp = this._root.querySelector(".vp");
      this._content = this._root.querySelector(".content");
      this._root.querySelector(".reset").addEventListener("click", (e) => { e.stopPropagation(); this._set(1, 0, 0); });
      this._vp.addEventListener("pointerdown", (e) => this._down(e));
      this._vp.addEventListener("pointermove", (e) => this._move(e));
      ["pointerup", "pointercancel", "pointerleave"].forEach((t) => this._vp.addEventListener(t, (e) => this._up(e)));
      // den Klick am Ende von Verschieben/Zoomen verschlucken, damit keine Lampe versehentlich schaltet
      this._vp.addEventListener("click", (e) => {
        if (this._suppressClick) { e.stopPropagation(); e.preventDefault(); this._suppressClick = false; }
      }, true);
      this._vp.addEventListener("wheel", (e) => {
        if (!e.ctrlKey) return;
        e.preventDefault();
        const r = this._vp.getBoundingClientRect();
        this._zoomAt(this._s * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - r.left, e.clientY - r.top);
      }, { passive: false });
    }
    const helpers = await window.loadCardHelpers();
    const card = await helpers.createCardElement(this._config.card);
    if (this._hass) card.hass = this._hass;
    this._content.replaceChildren(card);
    this._card = card;
    this._set(1, 0, 0);
  }

  set hass(hass) { this._hass = hass; if (this._card) this._card.hass = hass; }

  getCardSize() { return this._card && this._card.getCardSize ? this._card.getCardSize() : 3; }

  _set(s, x, y) {
    const w = this._vp ? this._vp.clientWidth : 0, h = this._vp ? this._vp.clientHeight : 0;
    s = Math.min(Math.max(s, 1), this._config.max_zoom);
    x = Math.min(0, Math.max(x, w - w * s));
    y = Math.min(0, Math.max(y, h - h * s));
    if (s <= 1.001) { s = 1; x = 0; y = 0; }
    this._s = s; this._x = x; this._y = y;
    if (this._content) this._content.style.transform = s === 1 ? "" : `translate(${x}px, ${y}px) scale(${s})`;
    if (this._vp) this._vp.classList.toggle("zoomed", s > 1);
  }

  _zoomAt(s, cx, cy) {
    s = Math.min(Math.max(s, 1), this._config.max_zoom);
    const k = s / this._s;
    this._set(s, cx - (cx - this._x) * k, cy - (cy - this._y) * k);
  }

  _down(e) {
    this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this._pointers.size === 2) {
      const [a, b] = [...this._pointers.values()];
      this._pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: this._s,
                      mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, tx: this._x, ty: this._y };
      for (const id of this._pointers.keys()) { try { this._vp.setPointerCapture(id); } catch (_) {} }
      this._moved = true;
    } else if (this._pointers.size === 1) {
      this._start = { x: e.clientX, y: e.clientY, tx: this._x, ty: this._y };
      this._moved = false;
    }
  }

  _move(e) {
    if (!this._pointers.has(e.pointerId)) return;
    this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const r = this._vp.getBoundingClientRect();
    if (this._pointers.size >= 2 && this._pinch) {
      const [a, b] = [...this._pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (this._pinch.d > 0) {
        const p = this._pinch;
        const s = Math.min(Math.max(p.s * d / p.d, 1), this._config.max_zoom);
        const k = s / p.s;
        const mx0 = p.mx - r.left, my0 = p.my - r.top;
        const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
        this._set(s, mx - (mx0 - p.tx) * k, my - (my0 - p.ty) * k);
      }
      e.preventDefault();
    } else if (this._pointers.size === 1 && this._s > 1 && this._start) {
      const dx = e.clientX - this._start.x, dy = e.clientY - this._start.y;
      if (!this._moved && Math.hypot(dx, dy) > 8) {
        this._moved = true;
        try { this._vp.setPointerCapture(e.pointerId); } catch (_) {}
      }
      if (this._moved) { this._set(this._s, this._start.tx + dx, this._start.ty + dy); e.preventDefault(); }
    }
  }

  _up(e) {
    if (!this._pointers.has(e.pointerId)) return;
    this._pointers.delete(e.pointerId);
    if (this._pointers.size < 2) this._pinch = null;
    if (this._pointers.size === 0) {
      if (this._moved) { this._suppressClick = true; setTimeout(() => { this._suppressClick = false; }, 400); }
      this._start = null;
    } else if (this._pointers.size === 1) {
      const p = [...this._pointers.values()][0];
      this._start = { x: p.x, y: p.y, tx: this._x, ty: this._y };
      this._moved = true;
    }
  }
}

if (!customElements.get("pinch-zoom-card")) {
  customElements.define("pinch-zoom-card", PinchZoomCard);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: "pinch-zoom-card", name: "Pinch-Zoom-Karte",
    description: "Zoomen mit zwei Fingern für eine eingebettete Karte (z. B. Grundriss)" });
}
