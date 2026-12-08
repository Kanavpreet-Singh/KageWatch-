import { regionById } from "@kagewatch/core";
import { LAND_DOTS } from "../land-dots";
import { INK, glow, lerp, rgba, span } from "./palette";
import type { Point } from "./landscape";

type Vector = [number, number, number];

const RAD = Math.PI / 180;

function toVector(lon: number, lat: number): Vector {
  const cos = Math.cos(lat * RAD);
  return [cos * Math.sin(lon * RAD), Math.sin(lat * RAD), cos * Math.cos(lon * RAD)];
}

const LAND: Vector[] = [];
for (let i = 0; i < LAND_DOTS.length; i += 2) LAND.push(toVector(LAND_DOTS[i]!, LAND_DOTS[i + 1]!));

const SCOUTS = ["iad", "fra", "sin"].map((id) => {
  const region = regionById(id)!;
  return { id, label: region.city, vector: toVector(region.lon, region.lat) };
});

const SERVICE = toVector(42, 22);

type View = { cx: number; cy: number; radius: number; lon: number; lat: number };

function project(v: Vector, view: View, lift = 1) {
  const yaw = view.lon * RAD;
  const pitch = view.lat * RAD;
  const x = v[0] * Math.cos(yaw) - v[2] * Math.sin(yaw);
  const z = v[0] * Math.sin(yaw) + v[2] * Math.cos(yaw);
  const y = v[1] * Math.cos(pitch) - z * Math.sin(pitch);
  const depth = v[1] * Math.sin(pitch) + z * Math.cos(pitch);
  return { x: view.cx + x * view.radius * lift, y: view.cy - y * view.radius * lift, z: depth };
}

function slerp(a: Vector, b: Vector, t: number): Vector {
  const dot = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const angle = Math.acos(dot);
  const s = Math.sin(angle) || 1;
  const wa = Math.sin((1 - t) * angle) / s;
  const wb = Math.sin(t * angle) / s;
  return [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb];
}

function sphere(ctx: CanvasRenderingContext2D, view: View, alpha: number) {
  const { cx, cy, radius } = view;
  glow(ctx, cx, cy, radius * 1.7, "86,120,190", 0.22 * alpha);

  const body = ctx.createRadialGradient(cx - radius * 0.45, cy - radius * 0.5, radius * 0.1, cx, cy, radius);
  body.addColorStop(0, rgba("37,55,92", alpha));
  body.addColorStop(1, rgba("10,16,29", alpha));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rgba(INK.washi, 0.2 * alpha);
  ctx.lineWidth = 1;
  ctx.stroke();

  const dot = Math.max(1, radius * 0.0075);
  for (const point of LAND) {
    const p = project(point, view);
    if (p.z <= 0) continue;
    ctx.fillStyle = rgba(INK.washi, (0.12 + p.z * 0.45) * alpha);
    ctx.fillRect(p.x - dot / 2, p.y - dot / 2, dot * (0.5 + p.z * 0.5), dot * (0.5 + p.z * 0.5));
  }
}

/** A great-circle route lifted off the surface, drawn up to `reach` of its length. */
function arc(
  ctx: CanvasRenderingContext2D,
  from: Vector,
  to: Vector,
  view: View,
  reach: number,
  rgb: string,
  alpha: number,
  time: number,
) {
  if (reach <= 0 || alpha <= 0) return;
  const steps = 48;
  const path: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * reach;
    const p = project(slerp(from, to, t), view, 1 + Math.sin(Math.PI * t) * 0.17);
    path.push(p);
  }
  ctx.strokeStyle = rgba(rgb, 0.55 * alpha);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  path.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();

  if (reach >= 1) {
    const at = path[Math.floor(((time * 0.45) % 1) * steps)]!;
    glow(ctx, at.x, at.y, 12, rgb, 0.9 * alpha);
  }
}

export function lantern(ctx: CanvasRenderingContext2D, at: Point, rgb: string, alpha: number, time: number, size = 4) {
  if (alpha <= 0) return;
  glow(ctx, at.x, at.y, size * 9, rgb, 0.55 * alpha);
  const pulse = (time * 0.6 + at.x * 0.01) % 1;
  ctx.strokeStyle = rgba(rgb, (1 - pulse) * 0.5 * alpha);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(at.x, at.y, size + pulse * size * 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = rgba(rgb, alpha);
  ctx.beginPath();
  ctx.arc(at.x, at.y, size, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * The second half of the story: beacons leave their peaks, settle on the globe
 * at their real coordinates, and then verify a failing service between them.
 */
export function drawNetwork(
  ctx: CanvasRenderingContext2D,
  options: {
    width: number;
    height: number;
    progress: number;
    time: number;
    beacons: Point[];
    lift: number;
    font: string;
  },
) {
  const { width, height, progress, time, beacons, lift, font } = options;
  const narrow = width < 768;
  const appear = span(progress, 0.36, 0.55);
  const travel = span(progress, 0.34, 0.58);
  const lit = [0.12, 0.18, 0.24].map((at) => span(progress, at, at + 0.06));

  const view: View = {
    cx: width * (narrow ? 0.5 : 0.66),
    cy: height * (narrow ? 0.34 : 0.5) + (1 - appear) * height * 0.18,
    radius: Math.min(width * (narrow ? 0.4 : 0.27), height * (narrow ? 0.24 : 0.36)) * (0.85 + appear * 0.15),
    lon: 40 + Math.sin(time * 0.12) * 5 - (1 - appear) * 55,
    lat: 32,
  };

  if (appear > 0) sphere(ctx, view, appear);

  const service = project(SERVICE, view);
  const connect = span(progress, 0.58, 0.68);
  const failures = [span(progress, 0.79, 0.82), span(progress, 0.85, 0.88)];
  // Frankfurt fails first and Singapore agrees; Washington still gets through.
  const failing = [0, failures[0]!, failures[1]!];

  SCOUTS.forEach((scout, i) => {
    const home = beacons[i]!;
    const target = project(scout.vector, view);
    const position = { x: lerp(home.x, target.x, travel), y: lerp(home.y + lift, target.y, travel) };
    const failed = failing[i]! > 0.5;

    arc(ctx, scout.vector, SERVICE, view, connect, failed ? INK.shu : INK.kin, appear, time + i * 0.3);

    // A faint signal between peaks before the beacons depart.
    if (travel < 1 && lit[i]! > 0) {
      ctx.strokeStyle = rgba(INK.kin, 0.22 * lit[i]! * (1 - travel));
      ctx.setLineDash([2, 6]);
      ctx.beginPath();
      ctx.moveTo(position.x, position.y);
      const next = beacons[(i + 1) % beacons.length]!;
      ctx.lineTo(next.x, next.y + lift);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    lantern(ctx, position, failed ? INK.shu : INK.kin, lit[i]!, time, narrow ? 3.5 : 4.5);

    const labelAlpha = span(progress, 0.55, 0.62);
    if (labelAlpha > 0) {
      const text = failed ? `${scout.label}: no response` : scout.label;
      ctx.font = `500 ${narrow ? 11 : 13}px ${font}`;
      const textWidth = ctx.measureText(text).width;
      const beside = position.x > service.x ? position.x + 12 : position.x - 12 - textWidth;
      ctx.textAlign = "left";
      ctx.fillStyle = rgba(failed ? INK.shu : INK.washi, labelAlpha);
      // Keep labels on screen when a region sits near the edge.
      ctx.fillText(text, Math.min(Math.max(beside, 8), width - textWidth - 8), position.y - 12);
    }
  });

  if (connect > 0) {
    const down = failing[2]! > 0.5;
    const rgb = down ? INK.shu : INK.seiji;
    lantern(ctx, service, rgb, connect, time * (down ? 2 : 1), narrow ? 5 : 7);
    ctx.font = `600 ${narrow ? 12 : 14}px ${font}`;
    ctx.textAlign = "center";
    ctx.fillStyle = rgba(rgb, connect);
    ctx.fillText(down ? "Your service is down" : "Your service", service.x, service.y + 30);
  }
}
