// Phone trips are self-contained. No URL, model key or backend session is needed.
import {
  defaults,
  layout,
  gateFloor,
  plan,
  type Floor,
  type Kind,
  type Location,
  type P,
} from "../indoor/plan";
import {
  airsideArea,
  dist,
  inFloor,
  unitsPerMetre,
  walk,
  type BoardingFloor,
} from "../indoor/terminal";
import { queueDeltaSeconds } from "../decision/traffic";
import { demoRoutes, landmarks } from "../t2/accessDemo";
import { china, local, timed, type Stage, type Timed } from "../t2/trip";
import type { AccessLeg } from "../t2/Access";
import { along } from "../t2/motion";

export const model = layout();
// Match the shared 3F international retail zone used by the web planner.
// It is reached immediately after security, even when the gate is on 4F.
const duty: Location = {
  id: "mobile-duty",
  kind: "duty",
  name: "国际出发免税集中区",
  f: "3F",
  x: 37,
  z: -37,
  minutes: 10,
  optional: true,
  note: "国际出发安检后的示意区域，营业信息请以现场为准。",
};
model.points.push(duty);
export const points = new Map(model.points.map((p) => [p.id, p]));
export const modes = {
  taxi: "打车",
  transit: "地铁",
  driving: "自驾",
  walking: "步行",
};
export const defaultTrip = () => {
  const day = local(Date.now() + 86400000).slice(0, 10);
  return {
    flight: "GM8306",
    gate: "B268",
    from: 4,
    travel: "taxi" as AccessLeg["travel"],
    leave: day + "T11:45",
    cutoff: day + "T14:45",
    bag: true,
    online: false,
    age: "" as "" | "child" | "young" | "adult" | "senior",
    relaxed: false,
    stepFree: false,
    firstVisit: false,
    busy: false,
    chair: false,
    buffer: 10,
  };
};
export type Trip = ReturnType<typeof defaultTrip>;
export type Stop = { id: string; minutes: number };
export const variants = (trip: Trip) =>
  demoRoutes(landmarks[trip.from], trip.leave, trip.gate.startsWith("A"));
// Same demo metres/minute as backend.accounts.Support.indoor_pace.
export function speed(trip: Trip) {
  if (trip.chair) return 0.8;
  const pace = trip.age
    ? { child: 57, young: 72, adult: 68, senior: 54 }[trip.age]
    : trip.stepFree
      ? 48
      : 68;
  return (trip.relaxed ? Math.min(54, pace) : pace) / 60;
}
export const length = (path: P[]) =>
  path.slice(1).reduce((a, v, i) => a + dist(path[i], v), 0) / unitsPerMetre;
export function journey(trip: Trip, stops: Stop[], carrying?: Kind) {
  const list = variants(trip);
  const leg = list.find((o) => o.travel === trip.travel) ?? list[0];
  const start = Date.parse(leg.arrival_at) + 300000;
  const route = plan({
    ...defaults,
    gate: trip.gate,
    origin: leg.entry,
    online: trip.online,
    bag: trip.bag,
    accessible: trip.chair || carrying === "wheelchair",
    liftsOnly: trip.stepFree || carrying === "trolley",
    stops: stops.map((s) => s.id),
  });
  const mps = carrying === "wheelchair" ? 0.8 : speed(trip);
  const itinerary: Stage[] = route.steps
    .filter((s) => s.poi.kind !== "board")
    .map((s) => {
      const p = s.poi;
      const minutes =
        p.kind === "wait" || p.kind === "gate"
          ? 0
          : (stops.find((a) => a.id === p.id)?.minutes ?? p.minutes);
      return {
        name: s.name,
        desc: s.desc,
        floor: p.f,
        path_xz: s.path,
        kind: p.kind,
        stop_id: p.id,
        next_floor: s.next,
        distance_m: s.m,
        walk_s: Math.ceil(s.m / mps),
        service_s:
          Math.round(minutes * 60) +
          (trip.busy && p.kind === "security" ? queueDeltaSeconds : 0),
      };
    });
  const visit = stops.find((s) => s.id === duty.id);
  if (visit && trip.gate.startsWith("A")) {
    const i = itinerary.findIndex((s) => s.kind === "security") + 1;
    const next = itinerary[i];
    if (i > 0 && next?.floor === "3F") {
      const start = next.path_xz[0],
        zone: P = [duty.x, duty.z];
      const approach: P[] = [start, [start[0], zone[1]], zone];
      const leave: P[] = [
        zone,
        ...next.path_xz.slice(next.path_xz[1]?.[1] === zone[1] ? 1 : 0),
      ];
      const into = length(approach);
      next.path_xz = leave;
      next.distance_m = length(leave);
      next.walk_s = Math.ceil(next.distance_m / mps);
      itinerary.splice(i, 0, {
        kind: duty.kind,
        stop_id: duty.id,
        floor: duty.f,
        name: duty.name,
        desc: duty.note,
        path_xz: approach,
        distance_m: into,
        walk_s: Math.ceil(into / mps),
        service_s: visit.minutes * 60,
      });
    }
  }
  const stages = timed(itinerary);
  return { list, leg, start, mps, stages, cutoff: china(trip.cutoff) };
}
export type Journey = ReturnType<typeof journey>;
export const end = (stages: Timed[]) => stages[stages.length - 1].end;
export function location(s: Timed, spent: number): P {
  const { x, z } = along(
    s,
    s.walk_s ? Math.min(1, Math.max(0, (spent - s.start) / s.walk_s)) : 1,
  );
  return [x, z];
}
function service(k: Kind, p: Location) {
  if (k === "pharmacy") return p.kind === k && /急救|AED/.test(p.name);
  return p.kind === k;
}
export function scheduledStop(
  kind: Kind,
  trip: Trip,
  mins: number,
  afterSecurity?: boolean,
): Stop | undefined {
  if (kind === "duty")
    return trip.gate.startsWith("A") && afterSecurity !== false
      ? { id: duty.id, minutes: mins }
      : undefined;
  const floor = gateFloor(trip.gate);
  // Before entering T2 prefer an early public stop for essential needs.
  if (
    kind === "pharmacy" ||
    (kind === "wc" && !afterSecurity) ||
    afterSecurity === false
  ) {
    const start =
      variants(trip).find((o) => o.travel === trip.travel)?.entry ?? "3F";
    for (const f of new Set([start, "3F"])) {
      const first = model.points.find(
        (p) =>
          p.optional &&
          p.f === f &&
          service(kind, p) &&
          !airsideArea(p.f, p.x, p.z),
      );
      if (first) return { id: first.id, minutes: mins };
    }
    if (afterSecurity === false) return;
  }
  const target =
    model.points.find(
      (p) =>
        p.optional &&
        service(kind, p) &&
        p.f === floor &&
        airsideArea(p.f, p.x, p.z) === trip.gate[0],
    ) ??
    (afterSecurity
      ? undefined
      : model.points.find(
          (p) =>
            p.optional &&
            service(kind, p) &&
            p.f === "3F" &&
            !airsideArea(p.f, p.x, p.z),
        ));
  return target ? { id: target.id, minutes: mins } : undefined;
}
export type Detour = { place: Location; path: P[]; meters: number };
export function zone(f: Floor, p: P) {
  return airsideArea(f, ...p) ?? "public";
}
// Follow pier centrelines beyond security. Public floors have a separate
// entrance checkpoint; a detour may not move across that boundary.
function side(f: Floor, p: P) {
  if (f === "3F") return p[1] > 101;
  if (f === "B1") return p[1] < -13;
  if (f === "1F") return p[1] > 100;
  if (f === "B2") return p[1] < 50;
  return false;
}
export function connect(f: Floor, from: P, to: P): P[] | undefined {
  if (!inFloor(to, f) || zone(f, from) !== zone(f, to)) return;
  const area = airsideArea(f, ...from);
  if (area) return [from, ...walk(f as BoardingFloor, area, from, to), to];
  if (side(f, from) !== side(f, to)) return;
  const [x, z] = from;
  const [tx, tz] = to;
  if (side(f, from)) {
    const aisle = (
      { B2: 43, B1: -19, "1F": 107, "3F": 118 } as Partial<
        Record<Floor, number>
      >
    )[f];
    if (aisle === undefined) return;
    return [from, [x, aisle], [tx, aisle], to];
  }
  if (f !== "3F") return [from, [x, 63], [tx, 63], to];
  // Stay outside the desks. Use the nearest longitudinal aisle from a desk.
  const aisle = (x: number) =>
    Math.max(-123.5, Math.min(123.5, (Math.floor(x / 19) + 0.5) * 19));
  const path: P[] = [from];
  const a = z < 12 ? 0 : 70,
    b = tz < 12 ? 0 : 70;
  const gap = aisle(x);
  if (z > 12 && z < 69) path.push([gap, z], [gap, a]);
  else path.push([x, a]);
  if (a !== b) path.push([gap, a], [gap, b]);
  if (tz > 12 && tz < 69) path.push([aisle(tx), b], [aisle(tx), tz]);
  else path.push([tx, b]);
  path.push(to);
  return path;
}
export function nearest(
  kind: Kind,
  f: Floor,
  at: P,
  stock: Record<string, number>,
): Detour | undefined {
  const options: Detour[] = [];
  for (const place of model.points) {
    if (place.f !== f || !service(kind, place) || stock[place.id] === 0)
      continue;
    const path = connect(f, at, [place.x, place.z]);
    if (path) options.push({ place, path, meters: length(path) });
  }
  return options.sort((a, b) => a.meters - b.meters)[0];
}
// Split the current leg at the red dot, preserving distance walked and any
// service already consumed. The next route returns to the same point.
export function split(stages: Timed[], i: number, spent: number) {
  const s = stages[i],
    at = location(s, spent),
    elapsed = Math.max(0, spent - s.start);
  let remain = s.walk_s ? Math.min(1, elapsed / s.walk_s) * s.distance_m : 0;
  let index = 1;
  while (index < s.path_xz.length) {
    const d = dist(s.path_xz[index - 1], s.path_xz[index]) / unitsPerMetre;
    if (d > remain) break;
    remain -= d;
    index++;
  }
  const left: P[] = [...s.path_xz.slice(0, index), at],
    right: P[] = [at, ...s.path_xz.slice(index)];
  const prefix: Stage[] = stages.slice(0, i);
  if (elapsed > 0)
    prefix.push({
      ...s,
      name: "已走路段",
      kind: "walk",
      next_floor: undefined,
      stop_id: null,
      path_xz: left,
      distance_m: length(left),
      walk_s: Math.min(elapsed, s.walk_s),
      service_s: Math.max(0, elapsed - s.walk_s),
    });
  const next: Stage = {
    ...s,
    path_xz: right,
    distance_m: length(right),
    walk_s: Math.max(0, s.walk_s - elapsed),
    service_s: Math.max(0, s.service_s - Math.max(0, elapsed - s.walk_s)),
  };
  return { prefix, next, at };
}
export function divert(
  stages: Timed[],
  i: number,
  spent: number,
  path: P[],
  mps: number,
  visit?: Stop,
) {
  const { prefix, next } = split(stages, i, spent);
  const place = visit && points.get(visit.id);
  const distance = length(path);
  const detour: Stage = {
    name: place?.name ?? "调整位置",
    kind: place?.kind ?? "relocate",
    floor: next.floor,
    path_xz: place ? path : [path.at(-1)!],
    distance_m: place ? distance : 0,
    walk_s: place ? Math.ceil(distance / mps) : 0,
    service_s: visit ? visit.minutes * 60 : 0,
    stop_id: place?.id,
    desc: place?.note ?? "从当前位置返回原路线。",
  };
  const resume = [...path.slice(1).reverse(), ...next.path_xz];
  return timed([
    ...prefix,
    detour,
    {
      ...next,
      path_xz: resume,
      distance_m: length(resume),
      walk_s: Math.ceil(distance / mps) + next.walk_s,
    },
    ...stages.slice(i + 1),
  ]);
}

// A same-zone gate change only replaces the route after the last committed
// checkpoint, service or scheduled visit. Inside a walking leg, split at the
// actual dot so even the approach to the previous gate remains in history.
export function changeGate(
  trip: Trip,
  gate: string,
  stages: Timed[],
  i: number,
  spent: number,
  mps: number,
  carrying?: Kind,
) {
  if (trip.gate[0] !== gate[0] || trip.gate === gate) return;
  const area = gate.startsWith("A") ? "A" : "B";
  const current = stages[i];
  const destination = points.get("wait" + gate);
  const scan = points.get("gate" + gate);
  if (!current || !destination || !scan) return;
  const security = stages.findIndex((s) => s.kind === "security");
  if (security < 0) return;
  // Retain all planned amenities and an already entered lift. Never pin the
  // new route to a transfer that hasn't started and is no longer necessary.
  let keep = security;
  for (let j = Math.max(i, security + 1); j < stages.length; j++) {
    const s = stages[j];
    if (
      s.kind === "wheelchair" ||
      s.kind === "trolley" ||
      s.kind === "equipment" ||
      (s.stop_id && points.get(s.stop_id)?.optional) ||
      (j === i && s.next_floor && spent >= s.start + s.walk_s)
    )
      keep = j;
  }
  const prefix =
    keep >= i ? stages.slice(0, keep + 1) : split(stages, i, spent).prefix;
  const last = prefix.at(-1);
  if (!last) return;
  let floor = last.next_floor ?? last.floor;
  let at: P = last.next_floor
    ? stages[prefix.length].path_xz[0]
    : last.path_xz.at(-1)!;
  const tail: Stage[] = [];
  const segment = (p: Location, path: P[], next_floor?: Floor) => {
    const distance_m = length(path);
    tail.push({
      floor,
      next_floor,
      stop_id: p.id,
      name: p.name + (next_floor ? " → " + next_floor : ""),
      path_xz: path,
      distance_m,
      walk_s: Math.ceil(distance_m / mps),
      service_s: next_floor ? p.minutes * 60 : 0,
      kind: p.kind,
      desc: p.note,
    });
    at = path.at(-1)!;
  };
  const pathTo = (p: Location): P[] => {
    const to: P = [p.x, p.z];
    const from: P = at[1] === -32 ? [at[0], -37] : at;
    return [at, ...walk(floor as BoardingFloor, area, from, to), to];
  };
  while (floor !== destination.f) {
    // Domestic 4F is the isolated East 6 branch. Other domestic 4F
    // transfers must pass through the secure bridge on 3F.
    const east = area === "B" && (floor === "4F" || destination.f === "4F");
    const to: Floor =
      east && floor !== "3F" && destination.f !== "3F" ? "3F" : destination.f;
    const options = model.points
      .filter(
        (p) =>
          p.group &&
          p.f === floor &&
          (p.kind === "lift" ||
            (p.kind === "escalator" &&
              !(trip.stepFree || trip.chair || carrying))) &&
          airsideArea(floor, p.x, p.z) === area &&
          points.has(p.group + to),
      )
      .map((p) => ({ p, path: pathTo(p) }));
    const best = options.sort(
      (a, b) =>
        (length(a.path) - length(b.path)) / mps +
        (a.p.minutes - b.p.minutes) * 60,
    )[0];
    if (!best) return;
    segment(best.p, best.path, to);
    const landing = points.get(best.p.group! + to)!;
    floor = to;
    at = [landing.x, landing.z];
  }
  segment(destination, pathTo(destination));
  segment(scan, [at, [scan.x, scan.z]]);
  return timed([...prefix, ...tail]);
}
