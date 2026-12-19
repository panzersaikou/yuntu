import { tr } from "../language";
import type { Floor, P } from "../indoor/plan";

export type Stage = {
  queue_s?: number | null;
  stop_id?: string | null;
  kind: string;
  name: string;
  desc: string;
  floor: Floor;
  next_floor?: Floor;
  path_xz: P[];
  distance_m: number;
  walk_s: number;
  service_s: number;
};
export type Timed = Stage & { start: number; end: number };
export const local = (ms: number) =>
  new Date(ms + 8 * 3600_000).toISOString().slice(0, 16);
export const china = (s: string) => Date.parse(s + "+08:00");
export const time = (ms: number, base = ms) => {
  const value = local(ms),
    day = value.slice(0, 10);
  if (day === local(base).slice(0, 10)) return value.slice(11);
  return (
    (day === local(base + 86400_000).slice(0, 10)
      ? tr("次日", "Next day")
      : day.slice(5)) +
    " " +
    value.slice(11)
  );
};
export function timed(stages: Stage[]): Timed[] {
  let end = 0;
  return stages.map((s) => {
    const start = end;
    end += s.walk_s + s.service_s;
    return { ...s, start, end };
  });
}
export const point = ([x, z]: P) => [x, 0, z];
