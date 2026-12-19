import { useEffect, useRef, useState } from "react";
import { LoaderCircle, LocateFixed, X } from "lucide-react";
import { tr } from "../language";
import type { Overlay, View } from "./Scene";
import type { Hotspot } from "./underground";
import type { mountPerspective } from "./perspective-engine";
import "./underground.css";

type Tip = Hotspot["kind"];
function hint(kind: Tip) {
  switch (kind) {
    case "screen":
      return tr(
        "请先完成入口初检。出发安检在办理值机、托运后进行。",
        "Complete entry screening here. Departure security is a separate step after check-in.",
      );
    case "transfer":
      return tr(
        "沿路线换层。需要无台阶路线，可请行程助手改走直梯。",
        "Follow the marked connection. Ask the assistant for a lift if you need step-free access.",
      );
    case "staff":
      return tr(
        "需要帮助？可以向现场工作人员咨询值机、换乘或无障碍服务。",
        "Airport staff can help with check-in, transfers and accessible services.",
      );
    case "traveler":
      return tr(
        "人群为模拟展示，请按地面箭头前进。",
        "Travellers are simulated. Follow the arrows on the floor.",
      );
  }
}

// This view uses the same world coordinates as the overview, including when
// the current stop falls outside the high-detail model's known landmarks.
export function Perspective({
  view,
  overlay,
  onUnavailable,
}: {
  view: View;
  overlay: Overlay;
  onUnavailable?: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<ReturnType<typeof mountPerspective>>();
  const latest = useRef({ overlay, onUnavailable });
  latest.current = { overlay, onUnavailable };
  const [status, setStatus] = useState<"loading" | "error" | "ready">(
    "loading",
  );
  const [turned, setTurned] = useState(false);
  const [tip, setTip] = useState<Tip>();
  const { floor, t2, gate } = view;
  const language = tr("zh", "en");
  useEffect(() => {
    let alive = true;
    setStatus("loading");
    setTurned(false);
    setTip(undefined);
    function fail() {
      if (!alive) return;
      engine.current?.dispose();
      engine.current = undefined;
      setStatus("error");
      latest.current.onUnavailable?.();
    }
    import("./perspective-engine")
      .then(({ mountPerspective }) => {
        if (!alive || !host.current) return;
        engine.current = mountPerspective(
          host.current,
          { floor, t2, gate },
          latest.current.overlay,
          {
            fail,
            ready: () => setStatus("ready"),
            turn: setTurned,
            select: setTip,
          },
        );
      })
      .catch(fail);
    return () => {
      alive = false;
      engine.current?.dispose();
      engine.current = undefined;
    };
  }, [floor, t2, gate, language]);
  useEffect(() => engine.current?.update(overlay), [overlay]);
  return (
    <>
      <div ref={host} className="scene-host" data-eye="true" />
      {status !== "ready" ? (
        <div className="scene-status" role="status">
          {status === "loading" ? (
            <>
              <LoaderCircle className="camera-spinner" aria-hidden />
              {tr("正在打开第一人称视角…", "Opening first-person view…")}
            </>
          ) : (
            tr(
              "三维画面不可用，请切换至 2D 地图。",
              "3D is unavailable. Switch to the 2D map.",
            )
          )}
        </div>
      ) : tip ? (
        <aside className="eye-tip" role="status">
          <span>{hint(tip)}</span>
          <button
            type="button"
            aria-label={tr("关闭", "Close")}
            onClick={() => setTip(undefined)}
          >
            <X size={18} aria-hidden />
          </button>
        </aside>
      ) : turned ? (
        <button
          className="scene-reset"
          type="button"
          onClick={() => engine.current?.reset()}
          title={tr("恢复路线朝向 (R)", "Face the route (R)")}
        >
          <LocateFixed size={17} aria-hidden />
          {tr("回正视角", "Recenter")}
        </button>
      ) : null}
    </>
  );
}
