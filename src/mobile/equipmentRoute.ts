import type { Floor, Location, P } from "../indoor/plan";
import type { Equipment } from "../t2/equipment";
import { timed, type Stage, type Timed } from "../t2/trip";
import {
  connect,
  length,
  location,
  model,
  points,
  speed,
  split,
  zone,
  type Trip,
} from "./journey";

export const station = (p: Pick<Location, "kind"> | Stage) =>
  p.kind === "wheelchair" || p.kind === "trolley";
const initial = Object.fromEntries(
  model.points.filter(station).map((p) => [p.id, p.initiallyEmpty ? 0 : 3]),
);
const pos = (p: Location): P => [p.x, p.z];

// Borrowing and returning are physical milestones. Scrubbing backwards or
// replaying a trip restores the stock at that instant without double booking.
export function inventory(stages: Timed[], spent: number) {
  const stock: Record<string, number> = { ...initial };
  let held: Equipment["held"] = null;
  let pending: Location | undefined;
  for (const s of stages) {
    if ((!station(s) && s.kind !== "equipment") || !s.stop_id) continue;
    const p = points.get(s.stop_id);
    if (!p || (p.kind !== "wheelchair" && p.kind !== "trolley")) continue;
    if (station(s)) pending = p;
    if (spent !== Infinity && (spent + 1e-6 < s.end || station(s))) continue;
    if (held) {
      stock[p.id]++;
      held = null;
    } else {
      stock[p.id]--;
      held = {
        kind: p.kind,
        id: "01",
        loan_id: "demo",
        station_id: p.id,
        floor: p.f,
        x: p.x,
        z: p.z,
      };
    }
  }
  return { stock, held, pending };
}

function walkStage(s: Stage, path: P[], mps: number): Stage {
  const path_xz = path.filter(
    (p, i) => !i || p[0] !== path[i - 1][0] || p[1] !== path[i - 1][1],
  );
  const distance_m = length(path_xz);
  return { ...s, path_xz, distance_m, walk_s: Math.ceil(distance_m / mps) };
}

function visit(p: Location, path: P[], mps: number, to?: Floor): Stage {
  return walkStage(
    {
      kind: p.kind,
      name: p.name + (to ? " → " + to : ""),
      desc: p.note,
      stop_id: p.id,
      floor: p.f,
      next_floor: to,
      path_xz: [],
      distance_m: 0,
      walk_s: 0,
      service_s: to ? Math.round(p.minutes * 60) : 0,
    },
    path,
    mps,
  );
}

function lifts(f: Floor, to: Floor) {
  return model.points.filter(
    (p) =>
      p.kind === "lift" && p.f === f && p.group && points.has(p.group + to),
  );
}

// Change only the unwalked transfers. Each lift has two real landings and
// both the approach and the onward walk must meet those landings exactly.
function stepFree(rest: Stage[], mps: number) {
  const result: Stage[] = [];
  let landing: P | undefined;
  for (const s of rest) {
    const from = landing ?? s.path_xz[0];
    if (s.next_floor && s.kind !== "lift") {
      const to = s.next_floor;
      const exit = s.floor === "3F" && from[1] === -32;
      const start: P = exit ? [from[0], -37] : from;
      const choices = lifts(s.floor, to).flatMap((lift) => {
        const path =
          length([start, pos(lift)]) < 0.01
            ? [start]
            : connect(s.floor, start, pos(lift));
        return path ? [{ lift, path }] : [];
      });
      const best = choices.sort((a, b) => length(a.path) - length(b.path))[0];
      if (!best) return;
      result.push(
        visit(best.lift, exit ? [from, ...best.path] : best.path, mps, to),
      );
      landing = pos(points.get(best.lift.group! + to)!);
      continue;
    }
    let path = s.path_xz;
    if (landing) {
      // Rejoin at the first corridor, never at the escalator itself.
      const target = path.length > 2 ? 1 : 0;
      const link = connect(s.floor, landing, path[target]);
      if (!link) return;
      path = [...link, ...path.slice(target + 1)];
    }
    result.push(walkStage(s, path, mps));
    landing = undefined;
  }
  return result;
}

type Approach = {
  via?: { out: Location; back: Location; path: P[] };
  path: P[];
};
function approach(f: Floor, at: P, p: Location): Approach | undefined {
  if (zone(f, at) !== zone(p.f, pos(p))) return;
  if (f === p.f) {
    if (at[0] === p.x && at[1] === p.z) return { path: [at] };
    if (
      f === "3F" &&
      p.kind === "trolley" &&
      p.initiallyEmpty &&
      at[0] - p.x === 8 &&
      at[1] === p.z - 8
    ) {
      return { path: [at, [at[0], p.z], pos(p)] };
    }
    const path = connect(f, at, pos(p));
    if (path) return { path };
    return;
  }
  // A voluntary change of level is legal only through a lift which serves
  // both points on the same side of security (including domestic vs intl).
  const paths = lifts(f, p.f).flatMap((out) => {
    const back = points.get(out.group! + p.f)!;
    const first = connect(f, at, pos(out));
    const last = connect(p.f, pos(back), pos(p));
    return first && last
      ? [{ via: { out, back, path: first }, path: last }]
      : [];
  });
  const cost = (a: (typeof paths)[number]) =>
    length(a.via.path) + length(a.path);
  return paths.sort((a, b) => cost(a) - cost(b))[0];
}

export function equipmentRoute(
  trip: Trip,
  stages: Timed[],
  index: number,
  spent: number,
  p: Location,
  blocked: boolean,
) {
  if (!station(p)) return;
  const { held, stock, pending } = inventory(stages, spent);
  if (pending || (held ? held.kind !== p.kind : !stock[p.id])) return;
  if (stages.some((s) => s.kind === "equipment" && s.end > spent + 1e-6))
    return;
  let i = index,
    offset = Math.max(0, spent);
  const current = stages[i];
  if (!current) return;
  // Never leave an active transfer, bypass an inspection, or walk back from
  // airside. Trolleys waiting at a checkpoint may still reach the return bay.
  if (
    !blocked &&
    (current.next_floor ||
      ["screen", "security", "border", "customs"].includes(current.kind)) &&
    offset >= current.start + current.walk_s
  ) {
    i++;
    offset = current.end;
  }
  if (!stages[i]) return;
  const screen = stages.findIndex((s) => s.kind === "screen");
  const security = stages.findIndex((s) => s.kind === "security");
  const control = stages.findIndex((s) => s.kind === "customs");
  if (control >= 0 && i > control && i <= security) return;
  const find = () => {
    const s = stages[i];
    const at = location(s, offset);
    // The security node itself sits on the boundary. Once cleared, the
    // legal outbound side is the secure cross-aisle at z=-37.
    const exit = i > security && s.floor === "3F" && at[1] === -32;
    const route = approach(s.floor, exit ? [at[0], -37] : at, p);
    if (route && exit) (route.via?.path ?? route.path).unshift(at);
    return route;
  };
  let route = find();
  if (!route && i <= screen && stages[screen + 1]) {
    i = screen + 1;
    offset = stages[i].start;
    route = find();
  }
  if (!route) return;
  const { prefix, next } = split(stages, i, offset);
  const { via, path } = route;
  const beforeSpeed = held?.kind === "wheelchair" ? 0.8 : speed(trip);
  const afterSpeed = !held && p.kind === "wheelchair" ? 0.8 : speed(trip);
  const detour: Stage[] = [];
  if (via) detour.push(visit(via.out, via.path, beforeSpeed, p.f));
  detour.push(visit(p, path, beforeSpeed));
  const eta = offset + detour.reduce((t, s) => t + s.walk_s + s.service_s, 0);
  // If the station is already on the next required level, its elevator
  // replaces the transfer. Do not return to the old floor just to go up again.
  let resumeIndex = i;
  if (via && next.next_floor) {
    let cursor = i;
    while (stages[cursor]?.next_floor) {
      if (stages[cursor].next_floor === p.f) {
        resumeIndex = cursor + 1;
        break;
      }
      cursor++;
    }
  }
  const unfinished = resumeIndex === i ? next : stages[resumeIndex];
  if (!unfinished) return;
  if (via && resumeIndex === i)
    detour.push(visit(via.back, [...path].reverse(), afterSpeed, next.floor));
  const reverse =
    resumeIndex === i
      ? [...(via?.path ?? path)].reverse()
      : connect(p.f, pos(p), unfinished.path_xz[0]);
  if (!reverse) return;
  // Rejoin the exact unfinished leg. Preserve the remaining service when
  // interrupted at a desk, and keep every completed stage unchanged.
  const straightforward = [
    "door",
    "wait",
    "lift",
    "stairs",
    "escalator",
    "checkin",
    "bag",
  ].includes(unfinished.kind);
  const onward = straightforward
    ? connect(unfinished.floor, reverse[0], unfinished.path_xz.at(-1)!)
    : undefined;
  const resume = walkStage(
    unfinished,
    onward ?? [...reverse.slice(0, -1), ...unfinished.path_xz],
    afterSpeed,
  );
  const tail = stepFree([resume, ...stages.slice(resumeIndex + 1)], afterSpeed);
  if (!tail) return;
  return { stages: timed([...prefix, ...detour, ...tail]), eta };
}

// Only the shared Live barrier can unlock a transaction. The original
// station remains a timeline milestone but is no longer a blocking target.
export function finishStation(
  stages: Timed[],
  index: number,
  spent: number,
  p: Location,
) {
  const s = stages[index];
  if (
    !s ||
    !station(s) ||
    s.stop_id !== p.id ||
    s.floor !== p.f ||
    Math.abs(spent - s.end) > 1e-6 ||
    length([location(s, spent), pos(p)]) > 0.1
  )
    return;
  const next = [...stages];
  next[index] = { ...s, kind: "equipment" };
  return next;
}

// Remove a pending stop from the remaining walk. Even if the traveller is
// already on the detour, retain the exact walked prefix and start there.
export function cancelStation(
  stages: Timed[],
  index: number,
  spent: number,
  mps: number,
) {
  return removeVisit(stages, index, spent, mps, stages.findIndex(station));
}

export function removeVisit(
  stages: Timed[],
  index: number,
  spent: number,
  mps: number,
  j: number,
) {
  const stop = stages[j],
    next = stages[j + 1];
  if (j < index || !stop || !next || stop.floor !== next.floor) return;
  const {
    prefix,
    at,
    next: remaining,
  } = split(stages, j, Math.max(spent, stop.start));
  const out = stop.path_xz,
    back = next.path_xz;
  // A detour normally returns to the interrupted leg along the same aisle.
  // Drop the unwalked mirror pair before calculating the new connection.
  let k = 0;
  while (
    k + 1 < Math.min(out.length, back.length) &&
    length([out[out.length - 2 - k], back[k + 1]]) < 0.01
  )
    k++;
  const direct =
    next.next_floor || ["door", "wait", "checkin", "bag"].includes(next.kind);
  const target = direct ? back.length - 1 : k;
  const join =
    length([at, back[target]]) < 0.01
      ? [at]
      : connect(stop.floor, at, back[target]);
  const route = join
    ? [...join, ...back.slice(target + 1)]
    : [...remaining.path_xz, ...back.slice(1)];
  const resume = walkStage(next, route, mps);
  return timed([
    ...prefix,
    resume,
    ...stages.slice(j + 2).map((s) => walkStage(s, s.path_xz, mps)),
  ]);
}
