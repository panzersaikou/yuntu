import { Component, Suspense, lazy, type ReactNode } from "react";
import type { IndoorWalkProps } from "../immersive/IndoorWalk";
import { Scene, type View, type Overlay } from "../navigation/Scene";
import { tr } from "../language";
import { point } from "./trip";
import { along } from "./motion";

const Walk = lazy(() =>
  import("../immersive/IndoorWalk").then((m) => ({ default: m.IndoorWalk })),
);

type Props = Omit<IndoorWalkProps, "fallback"> & {
  view: View;
  overlay: Overlay;
};

// Isolate a failed dynamic import or renderer from the running journey.
class CameraBoundary extends Component<{
  children: ReactNode;
  onFail: () => void;
}> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function FirstPerson({ view, overlay, ...props }: Props) {
  const { floor, index, stages, progress, position, simTime, onFail } = props;
  const stage = stages[index]?.floor === floor ? stages[index] : undefined;
  const location = stage && along(stage, progress);
  const anchor = position
    ? point(position)
    : location
      ? [location.x, 0, location.z]
      : overlay.traveler;
  const fail = () =>
    onFail(
      tr(
        "此设备暂时无法显示第一人称，已返回平面地图。",
        "First-person view is unavailable. Showing the floor plan.",
      ),
    );
  const underground = floor === "B1" || floor === "B2";
  const fallback = (
    <Scene
      immersive
      view={view}
      overlay={{
        lines: overlay.lines,
        pins: overlay.pins,
        equipment: overlay.equipment,
        highlighted: stage ? stage.path_xz.map(point) : [],
        traveler: anchor,
        progress: stage ? progress : undefined,
        underground: underground
          ? { clock: simTime, paused: false, crowd: props.crowd ?? "normal" }
          : undefined,
      }}
      onUnavailable={fail}
    />
  );
  return (
    <CameraBoundary onFail={fail}>
      {underground ? (
        fallback
      ) : (
        <Suspense
          fallback={
            <div className="t2-walkstatus" role="status">
              {tr("正在打开第一人称…", "Opening first-person view…")}
            </div>
          }
        >
          <Walk {...props} fallback={fallback} />
        </Suspense>
      )}
    </CameraBoundary>
  );
}
