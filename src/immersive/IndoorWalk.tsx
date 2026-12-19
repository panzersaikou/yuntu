import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { departureDoor, titles, type Floor, type P } from "../indoor/plan";
import type { Timed } from "../t2/trip";
import { WalkView, type WalkStep } from "./WalkView";
import { getModel } from "./model";
import { projectStages } from "./projection";
import type { Crowd } from "./life.js";
import geometry from "./projection.json";

export type IndoorWalkProps = {
  stages: Timed[];
  index: number;
  progress: number;
  floor: Floor;
  position?: P;
  gate: string;
  /** Shared Live/preview clock in seconds. */
  simTime: number;
  serviceProgress?: number;
  crowd?: Crowd;
  onFail: (message: string) => void;
  fallback: ReactNode;
};

type Projection = ReturnType<typeof projectStages>;
// Display geometry belongs to one immutable set of stages. Switching camera
// must not change how an already walked prefix was cut during a diversion.
const cache = new WeakMap<Timed[], Projection>();
function useProjection(stages: Timed[]) {
  const previous = useRef<Projection>();
  const steps = useMemo(() => {
    const saved = cache.get(stages);
    if (saved) return saved;
    try {
      const result = projectStages(stages, previous.current);
      cache.set(stages, result);
      return result;
    } catch (error) {
      console.warn("T2 projection unavailable", error);
      return [];
    }
  }, [stages]);
  useLayoutEffect(() => {
    previous.current = steps;
  }, [steps]);
  return steps;
}

function preview(
  floor: Floor,
  position: P | undefined,
  gate: string,
  stages: Timed[],
  steps: Projection,
): WalkStep | undefined {
  if (floor === "B1" || floor === "B2") return;
  if (position) {
    // A user can select a point on a different floor while Live continues.
    // Use its matching landmark, never a different floor's current step.
    const i = stages.findIndex((s) => {
      const p = s.path_xz.at(-1);
      return (
        s.floor === floor && p && p[0] === position[0] && p[1] === position[1]
      );
    });
    const step = steps[i];
    if (step) return { ...step, path_xy: [step.path_xy.at(-1)!] };
    // A selected POI may only exist in the lightweight T2. Keep its exact
    // location in the native first-person scene supplied by the host.
    return;
  }
  const doors: Record<number, number> = geometry.doors;
  const starts = {
    "1F": [0, 145],
    "2F": geometry.lifts.国内候机区电梯,
    "3F": [doors[departureDoor(gate.startsWith("A"))], 164],
    "4F": geometry.lifts.北指廊电梯,
  };
  return {
    name: titles[floor],
    kind: "walk",
    floor: parseInt(floor),
    path_xy: [starts[floor]],
    yaw: floor === "2F" ? -2.22 : floor === "4F" ? 0.68 : 0,
  };
}

export function IndoorWalk(props: IndoorWalkProps) {
  const { stages, floor, gate, index, position } = props;
  const steps = useProjection(stages);
  const current = index >= 0 && stages[index]?.floor === floor;
  const step = current
    ? steps[index]
    : preview(floor, position, gate, stages, steps);
  if (!step) return <>{props.fallback}</>;
  return (
    <WalkView
      step={step}
      model={getModel}
      progress={current ? props.progress : 1}
      serviceProgress={current ? props.serviceProgress : undefined}
      simTime={props.simTime}
      crowd={props.crowd}
      onFail={props.onFail}
    />
  );
}
