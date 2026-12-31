import { useReducedMotion } from "motion/react";
import { type RefObject, useEffect, useRef } from "react";
import { cn } from "../../../design-system/cn";
import { randomIndexes } from "../../../../shared/random-indexes";
import { CIPHER_ALPHABET } from "../../../design-system/glyphs";
import type { Pulse } from "../pulse";
import { fade, TWINKLE_GLOW, TWINKLE_MS } from "../twinkle";

const CELL_W = 13;
const CELL_H = 24;
const FONT = '500 12px "Geist Mono", ui-monospace, monospace';
const FRAME_MS = 1000 / 30;
/** Vitesse de l'onde, en pixels par seconde. */
const WAVE_SPEED = 1100;
const WAVE_LIFE_MS = 1600;

interface Wave {
  x: number;
  y: number;
  start: number;
  reached: number;
}

/**
 * Fond du haut de page : des caractères chiffrés, presque effacés, qui changent un à un
 * quand il arrive à l'écran, puis se posent. À chaque chiffrement (une frappe dans l'essai, un
 * secret qu'on scelle), une onde part de `origin` : un nouveau chiffré, tout le bruit change.
 * Rien à lire ici : le dessin est caché aux lecteurs d'écran.
 */
export function CipherField({ pulse, origin, className }: { pulse: Pulse; origin: RefObject<HTMLElement | null>; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion() ?? false;

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const ctx = context;

    let width = 0;
    let height = 0;
    let cols = 0;
    let rows = 0;
    let glyphs = new Uint8Array(0);
    let base = new Float32Array(0);
    let glow = new Float32Array(0);
    let tint = new Uint8Array(0);
    let ink = "#000";
    let seal = ink;
    const waves: Wave[] = [];

    const readColors = () => {
      const style = getComputedStyle(canvas);
      ink = style.color;
      seal = style.getPropertyValue("--seal").trim() || ink;
    };

    const drawCell = (index: number) => {
      const x = (index % cols) * CELL_W;
      const y = Math.floor(index / cols) * CELL_H;
      ctx.clearRect(x, y, CELL_W, CELL_H);
      const glowing = glow[index] ?? 0;
      ctx.globalAlpha = Math.min(1, (base[index] ?? 0) + glowing);
      ctx.fillStyle = (tint[index] ?? 0) === 1 && glowing > 0.04 ? seal : ink;
      ctx.fillText(CIPHER_ALPHABET[(glyphs[index] ?? 0) & 63] ?? "", x + CELL_W / 2, y + CELL_H / 2);
    };

    const drawAll = () => {
      ctx.clearRect(0, 0, width, height);
      for (let index = 0; index < cols * rows; index++) drawCell(index);
    };

    const layout = () => {
      // Relues à chaque fois : Safari lance parfois le script avant d'avoir appliqué la feuille de style.
      readColors();
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.font = FONT;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      cols = Math.ceil(width / CELL_W);
      rows = Math.ceil(height / CELL_H);
      const count = cols * rows;
      glyphs = crypto.getRandomValues(new Uint8Array(count));
      const shades = crypto.getRandomValues(new Uint8Array(count));
      base = new Float32Array(count);
      for (let index = 0; index < count; index++) base[index] = 0.05 + ((shades[index] ?? 0) / 255) * 0.08;
      glow = new Float32Array(count);
      tint = new Uint8Array(count);
      drawAll();
    };

    let ready = false;
    const appear = () => {
      ready = true;
      layout();
    };
    // Appelé aussi une première fois dès que le fond a une taille, avant que la police soit là.
    const resize = new ResizeObserver(() => {
      if (document.fonts.check(FONT)) appear();
      else void document.fonts.load(FONT).finally(appear);
    });
    resize.observe(canvas);
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    const recolor = () => {
      readColors();
      if (ready) drawAll();
    };
    scheme.addEventListener("change", recolor);

    if (reduce) {
      return () => {
        resize.disconnect();
        scheme.removeEventListener("change", recolor);
      };
    }

    // Une onde part de l'origine à chaque nouveau chiffré.
    const unsubscribe = pulse.subscribe(() => {
      const source = origin.current?.getBoundingClientRect();
      const field = canvas.getBoundingClientRect();
      if (!source) return;
      if (waves.length > 3) waves.shift();
      waves.push({
        x: source.left + source.width / 2 - field.left,
        y: source.top + Math.min(source.height / 2, 120) - field.top,
        start: performance.now(),
        reached: 0,
      });
      start();
    });

    // La boucle ne tourne que si le fond est à l'écran et qu'il a encore quelque chose à changer.
    let frame = 0;
    let running = false;
    let visible = false;
    let last = 0;
    let twinklesUntil = 0;
    const start = () => {
      twinklesUntil = performance.now() + TWINKLE_MS;
      if (running || !visible) return;
      running = true;
      frame = requestAnimationFrame(tick);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(frame);
    };
    const seen = new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
      if (visible) start();
      else stop();
    });
    seen.observe(canvas);

    const tick = (now: number) => {
      if (!running) return;
      frame = requestAnimationFrame(tick);
      const elapsed = now - last;
      if (!ready || elapsed < FRAME_MS) return;
      last = now;
      const count = cols * rows;
      if (count === 0) return;

      // Les lueurs d'avant s'éteignent, puis les nouvelles s'allument.
      let glowing = false;
      for (let index = 0; index < count; index++) {
        const value = glow[index] ?? 0;
        if (value <= 0) continue;
        glowing = true;
        const next = fade(value, elapsed);
        glow[index] = next;
        if (next < 0.04) tint[index] = 0;
        drawCell(index);
      }

      // Scintillement : quelques caractères changent à chaque image.
      const twinkle = now < twinklesUntil ? Math.max(2, Math.round(count * 0.0016)) : 0;
      const cells = randomIndexes(twinkle, count);
      const letters = crypto.getRandomValues(new Uint8Array(twinkle));
      for (let i = 0; i < twinkle; i++) {
        const index = cells[i] ?? 0;
        glyphs[index] = (letters[i] ?? 0) & 63;
        glow[index] = Math.max(glow[index] ?? 0, TWINKLE_GLOW);
        drawCell(index);
      }

      // Ondes : les cases que le front vient de franchir changent et s'allument.
      for (let w = waves.length - 1; w >= 0; w--) {
        const wave = waves[w];
        if (wave === undefined) continue;
        const age = now - wave.start;
        if (age > WAVE_LIFE_MS) {
          waves.splice(w, 1);
          continue;
        }
        const radius = (age / 1000) * WAVE_SPEED;
        const strength = 0.42 * (1 - age / WAVE_LIFE_MS);
        const fresh = crypto.getRandomValues(new Uint8Array(count));
        for (let index = 0; index < count; index++) {
          const dx = (index % cols) * CELL_W + CELL_W / 2 - wave.x;
          const dy = Math.floor(index / cols) * CELL_H + CELL_H / 2 - wave.y;
          const distance = Math.hypot(dx, dy);
          if (distance > wave.reached && distance <= radius) {
            glyphs[index] = fresh[index] ?? 0;
            glow[index] = Math.max(glow[index] ?? 0, strength);
            tint[index] = 1;
            drawCell(index);
          }
        }
        wave.reached = radius;
      }

      if (twinkle === 0 && waves.length === 0 && !glowing) stop();
    };

    return () => {
      stop();
      unsubscribe();
      seen.disconnect();
      resize.disconnect();
      scheme.removeEventListener("change", recolor);
    };
  }, [pulse, origin, reduce]);

  return <canvas ref={canvasRef} aria-hidden="true" className={cn("pointer-events-none absolute inset-0 size-full text-foreground contrast-more:hidden forced-colors:hidden", className)} />;
}
