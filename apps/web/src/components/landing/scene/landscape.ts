import { INK, glow, rgba, seeded } from "./palette";

type Ridge = { base: number; height: number; roughness: number; top: string; bottom: string; depth: number };

const RIDGES: Ridge[] = [
  { base: 0.7, height: 0.2, roughness: 3, top: "#2b3b60", bottom: "#1a2744", depth: 0.25 },
  { base: 0.78, height: 0.15, roughness: 4, top: "#1d2a47", bottom: "#121b30", depth: 0.45 },
  { base: 0.87, height: 0.11, roughness: 3, top: "#121a2c", bottom: "#0b111f", depth: 0.7 },
  { base: 0.97, height: 0.09, roughness: 5, top: "#090e17", bottom: "#090e17", depth: 1 },
];

export type Point = { x: number; y: number };

export type Landscape = {
  /** Draws sky, moon, ridges and tower. `lift` pushes the ground down out of view. */
  draw(ctx: CanvasRenderingContext2D, time: number, lift: number, opacity: number): void;
  beacons: Point[];
  tower: Point;
};

function ridgeLine(ridge: Ridge, index: number, width: number, height: number): Point[] {
  const random = seeded(97 + index * 131);
  const waves = Array.from({ length: ridge.roughness }, (_, i) => ({
    frequency: (i + 1) * (0.8 + random() * 1.4),
    phase: random() * Math.PI * 2,
    amplitude: 1 / (i + 1.3),
  }));
  const total = waves.reduce((sum, w) => sum + w.amplitude, 0);
  const points: Point[] = [];
  const step = Math.max(4, width / 220);

  for (let x = -step; x <= width + step; x += step) {
    const u = x / width;
    const noise = waves.reduce((sum, w) => sum + Math.sin(u * w.frequency * Math.PI * 2 + w.phase) * w.amplitude, 0);
    const shaped = Math.pow((noise / total + 1) / 2, 1.5);
    const grain = (random() - 0.5) * height * 0.004;
    points.push({ x, y: ridge.base * height - shaped * ridge.height * height * 1.5 + grain });
  }
  return points;
}

function heightAt(points: Point[], x: number): number {
  const next = points.findIndex((p) => p.x >= x);
  if (next <= 0) return points[0]!.y;
  const a = points[next - 1]!;
  const b = points[next]!;
  return a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y);
}

function layer(width: number, height: number, dpr: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(dpr, dpr);
  return { canvas, ctx };
}

function pine(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.beginPath();
  for (let tier = 0; tier < 4; tier++) {
    const top = y - size + tier * size * 0.22;
    const half = size * (0.12 + tier * 0.07);
    ctx.moveTo(x, top);
    ctx.lineTo(x + half, top + size * 0.28);
    ctx.lineTo(x - half, top + size * 0.28);
    ctx.closePath();
  }
  ctx.rect(x - size * 0.02, y - size * 0.2, size * 0.04, size * 0.25);
  ctx.fill();
}

/** A three-storey yagura on its stone base. Drawn upwards from `foot`. */
function watchtower(ctx: CanvasRenderingContext2D, foot: Point, unit: number, time: number) {
  const { x, y } = foot;
  ctx.fillStyle = "#070b13";

  ctx.beginPath();
  ctx.moveTo(x - unit * 1.5, y + unit * 0.5);
  ctx.quadraticCurveTo(x - unit * 1.1, y - unit * 0.2, x - unit * 0.95, y - unit * 0.8);
  ctx.lineTo(x + unit * 0.95, y - unit * 0.8);
  ctx.quadraticCurveTo(x + unit * 1.1, y - unit * 0.2, x + unit * 1.5, y + unit * 0.5);
  ctx.fill();

  let floor = y - unit * 0.8;
  const storeys = [
    { half: 0.78, wall: 0.55, roof: 1.35 },
    { half: 0.6, wall: 0.48, roof: 1.08 },
    { half: 0.42, wall: 0.44, roof: 0.86 },
  ];

  storeys.forEach((storey, i) => {
    ctx.fillStyle = "#070b13";
    ctx.fillRect(x - unit * storey.half, floor - unit * storey.wall, unit * storey.half * 2, unit * storey.wall);

    const windows = 3 - i;
    for (let w = 0; w < windows; w++) {
      const wx = x + (w - (windows - 1) / 2) * unit * 0.34;
      const wy = floor - unit * storey.wall * 0.55;
      const flicker = 0.85 + Math.sin(time * 3 + i * 2.1 + w * 4.7) * 0.1;
      glow(ctx, wx, wy, unit * 0.45, INK.kin, 0.35 * flicker);
      ctx.fillStyle = rgba(INK.kin, flicker);
      ctx.fillRect(wx - unit * 0.07, wy - unit * 0.1, unit * 0.14, unit * 0.2);
    }

    floor -= unit * storey.wall;
    const eave = unit * storey.roof;
    ctx.fillStyle = "#070b13";
    ctx.beginPath();
    ctx.moveTo(x - eave, floor - unit * 0.08);
    ctx.quadraticCurveTo(x - eave * 0.55, floor - unit * 0.05, x - unit * storey.half * 0.55, floor - unit * 0.34);
    ctx.lineTo(x + unit * storey.half * 0.55, floor - unit * 0.34);
    ctx.quadraticCurveTo(x + eave * 0.55, floor - unit * 0.05, x + eave, floor - unit * 0.08);
    ctx.quadraticCurveTo(x + eave * 0.6, floor + unit * 0.12, x, floor + unit * 0.1);
    ctx.quadraticCurveTo(x - eave * 0.6, floor + unit * 0.12, x - eave, floor - unit * 0.08);
    ctx.fill();
    // Moonlight catching the upper edge of each roof.
    ctx.strokeStyle = rgba(INK.washi, 0.28);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + unit * storey.half * 0.55, floor - unit * 0.34);
    ctx.quadraticCurveTo(x + eave * 0.55, floor - unit * 0.05, x + eave, floor - unit * 0.08);
    ctx.stroke();
    floor -= unit * 0.3;
  });

  ctx.fillStyle = "#070b13";
  ctx.fillRect(x - unit * 0.03, floor - unit * 0.45, unit * 0.06, unit * 0.45);
}

export function createLandscape(width: number, height: number, dpr: number): Landscape {
  const narrow = width < 768;
  // On tall screens the same peaks would turn into spikes, so flatten them.
  const lines = RIDGES.map((ridge, i) => ridgeLine(narrow ? { ...ridge, height: ridge.height * 0.55 } : ridge, i, width, height));

  const ridgeLayers = RIDGES.map((ridge, i) => {
    const { canvas, ctx } = layer(width, height, dpr);
    const points = lines[i]!;
    const peak = Math.min(...points.map((p) => p.y));
    const fill = ctx.createLinearGradient(0, peak, 0, ridge.base * height);
    fill.addColorStop(0, ridge.top);
    fill.addColorStop(1, ridge.bottom);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(points[0]!.x, height);
    for (const p of points) ctx.lineTo(p.x, p.y);
    ctx.lineTo(points[points.length - 1]!.x, height);
    ctx.closePath();
    ctx.fill();

    if (i >= 2) {
      const random = seeded(11 + i);
      ctx.fillStyle = i === 3 ? "#090e17" : "#0f1727";
      const count = Math.round(width / (i === 3 ? 38 : 55));
      for (let t = 0; t < count; t++) {
        const x = random() * width;
        const size = height * (i === 3 ? 0.05 : 0.028) * (0.5 + random());
        // Keep the approach to the tower and the headline clear.
        if (i === 3 && x < width * 0.45 && !narrow) continue;
        pine(ctx, x, heightAt(points, x) + size * 0.15, size);
      }
    }
    return canvas;
  });

  const sky = layer(width, height, dpr);
  const gradient = sky.ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, "#090e17");
  gradient.addColorStop(0.35, "#0f1830");
  gradient.addColorStop(0.62, "#26385f");
  gradient.addColorStop(0.75, "#3d5078");
  gradient.addColorStop(1, "#141d33");
  sky.ctx.fillStyle = gradient;
  sky.ctx.fillRect(0, 0, width, height);

  const random = seeded(5);
  const stars = Array.from({ length: Math.round((width * height) / 9000) }, () => ({
    x: random() * width,
    y: random() * height * 0.55,
    r: random() * 1.1 + 0.2,
    phase: random() * Math.PI * 2,
  }));

  const moon = {
    x: width * (narrow ? 0.72 : 0.7),
    y: height * (narrow ? 0.2 : 0.27),
    r: Math.min(width, height) * (narrow ? 0.12 : 0.13),
  };

  const towerLine = lines[2]!;
  const towerX = width * (narrow ? 0.7 : 0.76);
  const tower = { x: towerX, y: heightAt(towerLine, towerX) };
  const unit = Math.min(width, height) * (narrow ? 0.07 : 0.062);

  const beacons = [
    { x: width * (narrow ? 0.18 : 0.46), line: lines[1]! },
    { x: width * (narrow ? 0.42 : 0.58), line: lines[0]! },
    { x: width * 0.91, line: lines[0]! },
  ].map(({ x, line }) => ({ x, y: heightAt(line, x) }));

  const draw: Landscape["draw"] = (ctx, time, lift, opacity) => {
    if (opacity <= 0) return;
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.drawImage(sky.canvas, 0, 0, width, height);

    for (const star of stars) {
      ctx.fillStyle = rgba(INK.washi, 0.25 + Math.sin(time * 1.3 + star.phase) * 0.2);
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
      ctx.fill();
    }

    const moonY = moon.y - lift * height * 0.12;
    glow(ctx, moon.x, moonY, moon.r * 3.6, INK.washi, 0.2 * opacity);
    const disc = ctx.createLinearGradient(0, moonY - moon.r, 0, moonY + moon.r);
    disc.addColorStop(0, "#f6efdc");
    disc.addColorStop(1, "#c9c4b6");
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(moon.x, moonY, moon.r, 0, Math.PI * 2);
    ctx.fill();

    // Thin bands of cloud crossing the moon, as in a woodblock print. Their
    // ends dissolve, so they read as mist rather than as bars.
    for (const [dy, length, thickness, speed] of [
      [0.34, 3.4, 0.08, 5],
      [0.55, 2.4, 0.04, 8],
      [-0.5, 2.2, 0.025, 3.5],
    ] as const) {
      const centre = moon.x + Math.sin(time * 0.02 * speed) * moon.r * 0.3;
      const half = (moon.r * length) / 2;
      const band = ctx.createLinearGradient(centre - half, 0, centre + half, 0);
      band.addColorStop(0, "rgba(22,33,58,0)");
      band.addColorStop(0.35, "rgba(22,33,58,0.45)");
      band.addColorStop(0.65, "rgba(22,33,58,0.45)");
      band.addColorStop(1, "rgba(22,33,58,0)");
      ctx.fillStyle = band;
      ctx.beginPath();
      ctx.ellipse(centre, moonY + moon.r * dy, half, (moon.r * thickness) / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ridgeLayers.forEach((canvas, i) => {
      const ridge = RIDGES[i]!;
      const dy = lift * height * (0.35 + ridge.depth * 0.75);
      ctx.drawImage(canvas, 0, dy, width, height);
      if (i === 2) watchtower(ctx, { x: tower.x, y: tower.y + dy }, unit, time);

      if (i < 3) {
        const mistY = ridge.base * height + dy - height * 0.035;
        const drift = Math.sin(time * 0.06 + i * 2) * width * 0.08;
        const mist = ctx.createLinearGradient(0, mistY - height * 0.06, 0, mistY + height * 0.06);
        mist.addColorStop(0, "rgba(150,168,205,0)");
        mist.addColorStop(0.5, `rgba(150,168,205,${0.13 - i * 0.025})`);
        mist.addColorStop(1, "rgba(150,168,205,0)");
        ctx.fillStyle = mist;
        ctx.beginPath();
        ctx.ellipse(width / 2 + drift, mistY, width * 0.75, height * 0.06, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    ctx.restore();
  };

  return { draw, beacons, tower: { x: tower.x, y: tower.y - unit * 3 } };
}
