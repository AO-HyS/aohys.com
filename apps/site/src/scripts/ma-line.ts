/*
  Ma: one protagonist line that travels through the page's nodes. It runs in
  the gutter beside each block and turns only in the empty band between
  blocks, so it never crosses copy. It draws with scroll and each node fills
  with its pastel as the line reaches it.

  Markup: a container with `.ma`, an empty `<svg class="ma-line">`, and
  anchors marked `data-ma-node` ("before" = gutter left of the element,
  "above" = over its top edge, empty = element centre), optionally inside a
  `data-ma-block` whose bottom bounds the descent, with `data-ma-color`.
*/

const NS = "http://www.w3.org/2000/svg";

interface Anchor {
  x: number;
  y: number;
  bottom: number;
  c: string;
  minor: boolean;
  active: boolean;
}

export function mountMaLine(container: HTMLElement) {
  const svg = container.querySelector<SVGSVGElement>(":scope > .ma-line");
  if (!svg) return;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const track = document.createElementNS(NS, "path");
  track.setAttribute("class", "track");
  const glow = document.createElementNS(NS, "path");
  glow.setAttribute("class", "glow");
  const ink = document.createElementNS(NS, "path");
  ink.setAttribute("class", "ink");
  svg.append(track, glow, ink);

  let dots: SVGCircleElement[] = [];
  let halos: Array<SVGCircleElement | null> = [];
  let samples: Array<[number, number]> = [];
  let total = 0;
  let anchors: Anchor[] = [];
  let ticking = false;
  let lag = 0;

  function layout() {
    const box = container.getBoundingClientRect();
    svg!.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
    anchors = Array.from(
      container.querySelectorAll<HTMLElement>("[data-ma-node]"),
    )
      .filter((el) => el.getClientRects().length > 0)
      .map((el) => {
        const r = el.getBoundingClientRect();
        const mode = el.dataset.maNode;
        const block = el.closest<HTMLElement>("[data-ma-block]") ?? el;
        let x = r.left + r.width / 2 - box.left;
        let y = r.top + r.height / 2 - box.top;
        if (mode === "before") {
          const inset = box.width <= 860 ? 14 : 28;
          const lh = parseFloat(getComputedStyle(el).lineHeight);
          const firstLineMid = Number.isFinite(lh) ? lh * 0.5 : 20;
          x = Math.max(14, r.left - box.left - inset);
          y = r.top - box.top + Math.min(r.height / 2, firstLineMid);
        } else if (mode === "above") {
          y = r.top - box.top - 36;
        }
        return {
          x,
          y,
          bottom: block.getBoundingClientRect().bottom - box.top,
          c: el.dataset.maColor ?? "",
          minor: el.dataset.maSize === "minor",
          active: el.dataset.maActive === "true",
        };
      });
    if (anchors.length < 2) return;
    container.setAttribute("data-ma-mounted", "true");
    const f = (n: number) => n.toFixed(1);
    const first = anchors[0]!;
    let d = `M${f(first.x)} ${f(first.y)}`;
    for (let i = 1; i < anchors.length; i++) {
      const a = anchors[i - 1]!;
      const b = anchors[i]!;
      // Descend beside block a, cross sideways only in the empty band between blocks, then descend to b.
      const top = Math.max(a.y, Math.min(a.bottom + 28, b.y - 48));
      const bot = Math.min(b.y, Math.max(top + 40, b.y - 28));
      const band = Math.min(bot - top, 240);
      const y0 = top + (bot - top - band) / 2;
      const y1 = y0 + band;
      if (Math.abs(b.x - a.x) < 1) {
        d += ` L${f(b.x)} ${f(b.y)}`;
        continue;
      }
      d += ` L${f(a.x)} ${f(y0)}`;
      d += ` C${f(a.x)} ${f(y0 + band * 0.55)} ${f(b.x)} ${f(y1 - band * 0.55)} ${f(b.x)} ${f(y1)}`;
      d += ` L${f(b.x)} ${f(b.y)}`;
    }
    track.setAttribute("d", d);
    glow.setAttribute("d", d);
    ink.setAttribute("d", d);
    total = ink.getTotalLength();
    ink.style.strokeDasharray = `${total} ${total}`;
    glow.style.strokeDasharray = `${total} ${total}`;
    samples = [];
    for (let s = 0; s <= 240; s++) {
      const len = (total * s) / 240;
      samples.push([len, ink.getPointAtLength(len).y]);
    }
    dots.forEach((n) => n.remove());
    halos.forEach((n) => n?.remove());
    halos = [];
    dots = anchors.map((p, idx) => {
      if (idx > 0 && p.active) {
        const halo = document.createElementNS(NS, "circle");
        halo.setAttribute("class", "node-halo");
        halo.setAttribute("cx", String(p.x));
        halo.setAttribute("cy", String(p.y));
        halo.setAttribute("r", "10");
        if (p.c) halo.style.setProperty("--c", p.c);
        svg!.appendChild(halo);
        halos.push(halo);
      } else {
        halos.push(null);
      }
      const c = document.createElementNS(NS, "circle");
      c.setAttribute(
        "class",
        `node${p.minor ? " minor" : ""}${p.active ? " active" : ""}`,
      );
      c.setAttribute("cx", String(p.x));
      c.setAttribute("cy", String(p.y));
      c.setAttribute(
        "r",
        idx === 0 ? "0" : p.active ? "5" : p.minor ? "3.5" : "5",
      );
      if (p.c) c.style.setProperty("--c", p.c);
      svg!.appendChild(c);
      return c;
    });
    const box0 = container.getBoundingClientRect();
    const pageTop = box0.top + window.scrollY;
    lag = Math.max(
      0,
      window.innerHeight * 0.66 - pageTop - (anchors[0]?.bottom ?? 0),
    );
    update();
  }

  function lengthAtY(y: number) {
    for (let i = 1; i < samples.length; i++) {
      const b = samples[i]!;
      if (b[1] >= y) {
        const a = samples[i - 1]!;
        const t = (y - a[1]) / Math.max(1, b[1] - a[1]);
        return a[0] + (b[0] - a[0]) * Math.min(1, Math.max(0, t));
      }
    }
    return total;
  }

  function update() {
    ticking = false;
    if (!total) return;
    const reduced = reducedMotion.matches;
    const box = container.getBoundingClientRect();
    const reachY = reduced
      ? Infinity
      : Math.max(
          window.innerHeight * 0.66 - box.top - lag,
          anchors[0]?.bottom ?? 0,
        );
    const len = reduced ? total : lengthAtY(reachY);
    ink.style.strokeDashoffset = String(total - len);
    glow.style.strokeDashoffset = String(total - len);
    anchors.forEach((p, i) => {
      const on = String(reduced || p.active || p.y <= reachY);
      dots[i]?.setAttribute("data-on", on);
      halos[i]?.setAttribute("data-on", on);
    });
  }

  const onScroll = () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(update);
    }
  };

  layout();
  window.addEventListener("scroll", onScroll, { passive: true });
  new ResizeObserver(() => layout()).observe(container);
  if (document.fonts?.ready) void document.fonts.ready.then(layout);
  reducedMotion.addEventListener("change", update);
  window.addEventListener("load", layout);
}

/* Reveal helpers used by the home "How I build" line and interior Ma grids. */
export function mountInViewFlags(root: ParentNode = document) {
  const targets = Array.from(
    root.querySelectorAll<HTMLElement>("[data-hz-inview]"),
  );
  if (!targets.length) return;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (reducedMotion.matches || !("IntersectionObserver" in window)) {
    targets.forEach((el) => el.setAttribute("data-on", "true"));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.setAttribute("data-on", "true");
          io.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.15 },
  );
  targets.forEach((el) => io.observe(el));
}

/* Only one element may carry the "lens" view-transition name; move it to the orb the visitor clicked. */
export function mountLensViewTransitionSource() {
  const holders = () =>
    document.querySelectorAll<HTMLElement>(
      ".hz-lens, .ma-hero-orb, .hz-orb, .hz-plate",
    );
  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const link = target.closest<HTMLAnchorElement>("a[data-vt-from]");
    if (!link) return;
    const src = document.querySelector<HTMLElement>(link.dataset.vtFrom ?? "");
    if (!src) return;
    holders().forEach((el) => {
      el.style.viewTransitionName = "none";
    });
    src.style.viewTransitionName = "lens";
  });
  window.addEventListener("pageshow", () => {
    holders().forEach((el) => {
      el.style.viewTransitionName = "";
    });
  });
}
