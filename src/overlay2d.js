import { PALETTE, clamp, smoothstep } from "./constants.js";

function parseVttTime(str) {
  const m = str.trim().match(/^(?:(\d+):)?(\d{2}):(\d{2})[.,](\d{3})$/);
  if (!m) return 0;
  const h = Number(m[1] || 0);
  const min = Number(m[2]);
  const s = Number(m[3]);
  const ms = Number(m[4]);
  return h * 3600 + min * 60 + s + ms / 1000;
}

export function parseVtt(vttText) {
  const blocks = vttText.replace(/\r/g, "").split(/\n\n+/);
  const cues = [];
  for (const b of blocks) {
    const lines = b.split("\n").map((l) => l.trim()).filter(Boolean);
    const arrowIdx = lines.findIndex((l) => l.includes("-->"));
    if (arrowIdx === -1) continue;
    const [a, c] = lines[arrowIdx].split("-->");
    const start = parseVttTime(a);
    const end = parseVttTime((c || "").trim().split(/\s+/)[0]);
    const textLines = lines.slice(arrowIdx + 1);
    if (textLines.length && end > start) {
      cues.push({ start, end, lines: textLines });
    }
  }
  return cues;
}

export function createOverlay2D(canvasEl, cues) {
  const ctx = canvasEl.getContext("2d");
  const W = 1280;
  const H = 720;
  canvasEl.width = W;
  canvasEl.height = H;

  function drawRoundedRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function renderOverlay(t, dur, { miracleFlash = 0, isSheet = false } = {}) {
    ctx.clearRect(0, 0, W, H);

    // Subtle filmic radial vignette
    const vig = ctx.createRadialGradient(W * 0.5, H * 0.48, H * 0.38, W * 0.5, H * 0.5, W * 0.72);
    vig.addColorStop(0.0, "rgba(7,13,20,0.0)");
    vig.addColorStop(1.0, "rgba(7,13,20,0.42)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    // Warm golden flash pulse on staff impact
    if (miracleFlash > 0.005) {
      ctx.fillStyle = `rgba(255, 224, 156, ${clamp(miracleFlash * 0.16, 0, 0.20).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }

    if (isSheet) return;

    // Opening title in upper negative sky space (t = 1.4 -> 7.6s)
    const titleIn = smoothstep(1.4, 2.3, t);
    const titleOut = 1.0 - smoothstep(6.6, 7.6, t);
    const titleAlpha = titleIn * titleOut;
    if (titleAlpha > 0.005) {
      ctx.save();
      ctx.globalAlpha = titleAlpha;
      const ySlide = (1.0 - titleIn) * 14;

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(7, 13, 20, 0.78)";
      ctx.shadowBlur = 16;

      ctx.font = '600 44px "Cinzel", serif';
      ctx.fillStyle = PALETTE.ivoryText;
      ctx.fillText("LAUT MERAH", W * 0.5, 108 + ySlide);

      // Gold hairline divider
      const ruleW = 190 * titleIn;
      ctx.strokeStyle = PALETTE.goldAccent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(W * 0.5 - ruleW * 0.5, 140 + ySlide);
      ctx.lineTo(W * 0.5 + ruleW * 0.5, 140 + ySlide);
      ctx.stroke();

      ctx.font = '500 17px "Inter", sans-serif';
      ctx.fillStyle = "#E8D7B9";
      ctx.fillText("MUKJIZAT NABI MUSA", W * 0.5, 164 + ySlide);
      ctx.restore();
    }

    // Active VTT Subtitle pill (bottom-center, safe margin 44px)
    const active = cues.find((c) => t >= c.start && t <= c.end);
    if (active) {
      const fadeIn = smoothstep(active.start, active.start + 0.16, t);
      const fadeOut = 1.0 - smoothstep(active.end - 0.16, active.end, t);
      const alpha = clamp(Math.min(fadeIn, fadeOut), 0, 1);
      if (alpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = '500 22px "Inter", sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        const lineHeight = 30;
        const lines = active.lines.slice(0, 2);
        let maxW = 0;
        for (const l of lines) {
          maxW = Math.max(maxW, ctx.measureText(l).width);
        }

        const padX = 24;
        const padY = 12;
        const boxW = Math.min(W - 120, maxW + padX * 2);
        const boxH = lines.length * lineHeight + padY * 2;
        const boxX = (W - boxW) * 0.5;
        const boxY = H - 46 - boxH;

        drawRoundedRect(boxX, boxY, boxW, boxH, 10);
        ctx.fillStyle = "rgba(7, 13, 20, 0.74)";
        ctx.fill();
        ctx.strokeStyle = "rgba(232, 155, 72, 0.34)";
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = PALETTE.ivoryText;
        ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
        ctx.shadowBlur = 4;
        for (let i = 0; i < lines.length; i++) {
          const ly = boxY + padY + lineHeight * (i + 0.5);
          ctx.fillText(lines[i], W * 0.5, ly);
        }
        ctx.restore();
      }
    }

    // Gentle open fade from black & closing fade to black
    const openBlack = 1.0 - smoothstep(0.0, 0.55, t);
    const endBlack = smoothstep(dur - 1.4, dur - 0.1, t);
    const fadeBlack = Math.max(openBlack, endBlack);
    if (fadeBlack > 0.005) {
      ctx.fillStyle = `rgba(5, 8, 13, ${clamp(fadeBlack, 0, 1).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  return { renderOverlay };
}
