import { useEffect, useLayoutEffect, useMemo, useReducer, useRef } from "react";
import type { AccessLeg } from "./Access";
import type { Timed } from "./trip";

// Route offsets are seconds since departure. Only clock and ETA are epoch ms.
export function liveRoute(
  leg: AccessLeg | null,
  start: number,
  stages: Timed[],
  trolley: boolean,
) {
  const arrival = leg ? Date.parse(leg.arrival_at) : start;
  const departure = leg ? Date.parse(leg.departure_at) : start;
  const outdoor = Math.max(0, (arrival - departure) / 1000);
  const indoor = outdoor + Math.max(0, (start - arrival) / 1000);
  const duration = indoor + (stages.at(-1)?.end ?? 0);
  // Stop at the exact end of the walk even if a high-speed tick or a seek
  // spans multiple stages. A confirmed or cancelled stop becomes history.
  const control = stages.findIndex(
    (s) =>
      (!!s.stop_id && (s.kind === "trolley" || s.kind === "wheelchair")) ||
      (trolley && (s.kind === "customs" || s.kind === "security")),
  );
  const target = stages[control];
  const stationId =
    target?.kind === "wheelchair" || target?.kind === "trolley"
      ? target.stop_id || undefined
      : undefined;
  const barrier =
    control < 0
      ? Infinity
      : indoor + stages[control].start + stages[control].walk_s;

  // A changed start, entrance, destination or access leg is a different trip.
  // Equipment can change transfer floors, counters and timing within that trip.
  const first = stages[0],
    last = stages.at(-1);
  const trip = JSON.stringify([
    start,
    departure,
    arrival,
    leg?.mode,
    leg?.origin.id,
    leg?.destination.id,
    first?.floor,
    first?.path_xz[0],
    last?.name,
    last?.path_xz.at(-1),
  ]);
  const schedule = JSON.stringify(
    stages.map((s) => [
      s.kind,
      s.name,
      s.floor,
      s.next_floor,
      s.walk_s,
      s.service_s,
      s.stop_id,
    ]),
  );
  return {
    trip,
    schedule,
    departure,
    outdoor,
    indoor,
    duration,
    stages,
    control,
    stationId,
    barrier,
  };
}

type Route = ReturnType<typeof liveRoute>;

export function initialLive(route: Route, speed = 1) {
  return {
    route,
    speed,
    active: false,
    running: false,
    holding: false,
    spent: 0,
    elapsed: 0,
    seekRevision: 0,
    at: 0,
  };
}
type State = ReturnType<typeof initialLive>;
type Action = (
  | { type: "route"; route: Route }
  | { type: "anchor"; route: Route; spent: number; hold: boolean }
  | { type: "holding"; hold: boolean }
  | { type: "seek"; seconds: number }
  | { type: "speed"; speed: number }
  | { type: "begin" | "pause" | "hold" | "tick" | "end" }
) & { at: number };

function stageAt(route: Route, spent: number) {
  if (spent >= route.barrier) return route.control;
  const index = route.stages.findIndex((s) => spent < route.indoor + s.end);
  return index < 0 ? Math.max(0, route.stages.length - 1) : index;
}

export function liveView(state: State) {
  const { active, running, holding, spent, elapsed, speed, route } = state;
  const { departure, outdoor, indoor, duration } = route;
  const blocked = active && spent >= route.barrier;
  const stageIndex = stageAt(route, spent);
  const stage = route.stages[stageIndex];
  const phase =
    spent < outdoor
      ? "outdoor"
      : spent < indoor
        ? "transfer"
        : spent >= duration && !blocked
          ? "arrived"
          : "indoor";
  const progress =
    spent < indoor || !stage
      ? 0
      : !stage.walk_s || blocked
        ? 1
        : Math.min(
            1,
            Math.max(0, (spent - indoor - stage.start) / stage.walk_s),
          );
  const clock = departure + elapsed * 1000;
  return {
    active,
    running,
    holding,
    blocked,
    stationId: active ? route.stationId : undefined,
    spent,
    seekRevision: state.seekRevision,
    indoor,
    duration,
    speed,
    stageIndex,
    progress,
    outdoorProgress: outdoor ? Math.min(1, spent / outdoor) : 1,
    phase,
    clock,
    eta: clock + (duration - spent) * 1000,
  } as const;
}

// Rematch a milestone rather than an array index. A through lift can replace
// two escalators and shift every later stage. Preserve service progress too.
function remap(state: State, route: Route) {
  const { spent, route: old } = state;
  // Committing a loan changes the trolley barrier on the same anchored
  // schedule. Do not rematch repeated milestones and move the passenger.
  if (
    spent < old.indoor ||
    old.stages === route.stages ||
    old.schedule === route.schedule
  )
    return spent;
  if (spent >= old.duration && spent < old.barrier) return route.duration;
  const index = stageAt(old, spent);
  const from = old.stages[index];
  if (!from) return spent;
  const to =
    route.stages.find((s) => s.floor === from.floor && s.name === from.name) ??
    route.stages.find(
      (s) =>
        s.floor === from.floor &&
        (s.kind === from.kind || (!!from.next_floor && !!s.next_floor)),
    ) ??
    (from.next_floor &&
      route.stages.find((s) => s.next_floor === from.next_floor)) ??
    route.stages[Math.min(index, route.stages.length - 1)];
  if (!to) return spent;
  const offset = spent - old.indoor - from.start;
  const section =
    offset < from.walk_s
      ? to.walk_s * (offset / from.walk_s)
      : to.walk_s +
        (from.service_s
          ? to.service_s * ((offset - from.walk_s) / from.service_s)
          : 0);
  return route.indoor + to.start + section;
}

function locate(state: State, spent: number, elapsed: number) {
  const { duration, barrier } = state.route;
  const arrived = spent >= duration && spent < barrier;
  return {
    ...state,
    spent,
    elapsed,
    running: state.running && !arrived,
    holding: state.holding && !arrived,
  };
}

// Settle wall time at the old speed BEFORE applying any user action. A delayed
// frame can consume several walks and queues, never time past final arrival.
function advance(state: State, at: number) {
  if (!state.running || at <= state.at) return state;
  const { duration, barrier } = state.route;
  const delta = ((at - state.at) / 1000) * state.speed;
  const elapsed =
    state.holding || barrier <= duration
      ? delta
      : Math.min(delta, duration - state.spent);
  const spent = state.holding
    ? state.spent
    : Math.min(state.spent + delta, barrier, duration);
  return locate({ ...state, at }, spent, state.elapsed + elapsed);
}

export function liveReducer(prev: State, action: Action): State {
  const { at } = action;
  if (action.type === "holding") {
    // Lock the dot at the visible frame during a drag or confirmation.
    if (!prev.active || prev.spent >= prev.route.duration) return prev;
    // Lock the rendered location without losing time between animation frames.
    const settled = advance({ ...prev, holding: true }, at);
    return { ...settled, holding: action.hold, at };
  }
  if (action.type === "anchor") {
    // The server has kept the walked prefix. Never rematch by a station
    // name or restart at the entrance on a confirmed change of gate.
    const { route, spent, hold } = action;
    const state = advance(prev, at);
    // A new gate can be announced while waiting at the old one. Only
    // restart a clock stopped by arrival, never a user's mid-trip pause.
    const leavingGate =
      state.active &&
      state.spent >= state.route.duration &&
      spent < route.duration;
    return locate(
      {
        ...state,
        route,
        holding: hold,
        running: state.running || leavingGate,
        at,
      },
      Math.min(spent, route.duration, route.barrier),
      state.elapsed,
    );
  }
  if (
    action.type === "route" &&
    prev.route.trip === action.route.trip &&
    prev.route.control === action.route.control &&
    prev.route.schedule === action.route.schedule
  )
    return prev;
  const state = advance(prev, at);
  const { route, speed, active, spent, elapsed } = state;
  switch (action.type) {
    case "tick":
      return state;
    case "end":
      return initialLive(route, speed);
    case "begin":
      if (!route.duration) return state;
      return { ...initialLive(route, speed), active: true, running: true, at };
    case "pause":
      if (!active || spent >= route.duration) return state;
      return { ...state, running: !state.running, at };
    case "hold":
      if (!active || spent >= route.duration || spent >= route.barrier)
        return state;
      return { ...state, holding: !state.holding };
    case "speed":
      return Number.isFinite(action.speed) && action.speed > 0
        ? { ...state, speed: action.speed }
        : state;
    case "seek": {
      if (!active || !Number.isFinite(action.seconds)) return state;
      const next = Math.max(
        0,
        Math.min(action.seconds, route.duration, route.barrier),
      );
      // A deliberate time jump invalidates an in-flight question or preview.
      // Normal clock ticks keep the conversation and recalculate at confirmation.
      return locate(
        { ...state, seekRevision: state.seekRevision + 1 },
        next,
        Math.max(0, elapsed + next - spent),
      );
    }
    case "route": {
      const next = action.route;
      if (!active || route.trip !== next.trip) return initialLive(next, speed);
      const target = Math.min(remap(state, next), next.barrier, next.duration);
      return locate({ ...state, route: next }, target, elapsed);
    }
  }
}

export function useLive(
  leg: AccessLeg | null,
  start: number,
  stages: Timed[],
  trolley: boolean,
) {
  const route = useMemo(
    () => liveRoute(leg, start, stages, trolley),
    [leg, start, stages, trolley],
  );
  const [state, dispatch] = useReducer(liveReducer, route, initialLive);
  useLayoutEffect(() => {
    dispatch({ type: "route", route, at: performance.now() });
  }, [route]);
  useEffect(() => {
    if (!state.running) return;
    const timer = window.setInterval(
      () => dispatch({ type: "tick", at: performance.now() }),
      80,
    );
    return () => window.clearInterval(timer);
  }, [state.running]);
  const stateRef = useRef(state);
  useLayoutEffect(() => {
    stateRef.current = state;
  }, [state]);
  const controls = useMemo(
    () => ({
      readClock: () =>
        liveView(advance(stateRef.current, performance.now())).clock,
      begin: () => dispatch({ type: "begin", at: performance.now() }),
      end: () => dispatch({ type: "end", at: performance.now() }),
      togglePause: () => dispatch({ type: "pause", at: performance.now() }),
      toggleHold: () => dispatch({ type: "hold", at: performance.now() }),
      setHolding: (hold: boolean) =>
        dispatch({ type: "holding", hold, at: performance.now() }),
      anchor: (stages: Timed[], spent: number, hold: boolean) =>
        dispatch({
          type: "anchor",
          route: liveRoute(leg, start, stages, trolley),
          spent,
          hold,
          at: performance.now(),
        }),
      seek: (seconds: number) =>
        dispatch({ type: "seek", seconds, at: performance.now() }),
      setSpeed: (speed: number) =>
        dispatch({ type: "speed", speed, at: performance.now() }),
    }),
    [leg, start, trolley],
  );
  // Keep the index valid during the render which replaces the stage list,
  // even before the layout effect settles the old monotonic clock.
  const current =
    route === state.route
      ? state
      : liveReducer(state, { type: "route", route, at: state.at });
  return { ...liveView(current), ...controls };
}
