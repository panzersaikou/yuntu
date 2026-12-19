import { tr } from "../language";
import { useEffect, useRef, useState } from "react";
import {
  Crosshair,
  Hand,
  Layers,
  LoaderCircle,
  Maximize,
  Minus,
  Plus,
  Route,
} from "lucide-react";
import type { layout } from "../indoor/plan";
import { MapSymbols } from "./MapSymbols";
import { Traveler } from "./Traveler";
import type { P } from "../indoor/terminal";
import { Perspective } from "./Perspective";
import "./camera.css";

export type Pin = {
  point: number[];
  name: string;
  id?: string;
  priority?: number;
};
export type Overlay = {
  lines: number[][][];
  highlighted: number[][];
  pins: Pin[];
  traveler?: number[];
  progress?: number;
  underground?: {
    crowd: "off" | "normal" | "busy";
    clock: number;
    paused: boolean;
  };
  onDragStart?: () => void;
  onDrop?: (x: number, z: number) => void;
  onDragCancel?: () => void;
  equipment?: {
    counts: Record<string, number>;
    carrying?: "wheelchair" | "trolley";
  };
};
export type View = {
  floor: string;
  t2: ReturnType<typeof layout>;
  gate: string;
};
type Mode = "free" | "route" | "follow";
export type Engine = {
  update: (data: Overlay) => void;
  dispose: () => void;
  zoom: (factor: number) => void;
  pan: (enabled: boolean) => void;
  top: (enabled: boolean) => void;
  mode: (value: Mode) => void;
  focus: (point: number[]) => void;
  ground: (x: number, y: number) => P | undefined;
};

type SceneProps = {
  view: View;
  overlay: Overlay;
  onPick?: (id: string) => void;
  back?: () => void;
  focusPoint?: number[];
  walking?: boolean;
  immersive?: boolean;
  onUnavailable?: () => void;
};

export function Scene(props: SceneProps) {
  if (props.immersive)
    return (
      <Perspective
        view={props.view}
        overlay={props.overlay}
        onUnavailable={props.onUnavailable}
      />
    );
  return <Overview {...props} />;
}

function Overview({
  view,
  overlay,
  onPick,
  back,
  focusPoint,
  walking,
}: SceneProps) {
  const host = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  const engine = useRef<Engine>();
  const opening = tr("正在打开白云 T2 楼层…", "Opening Baiyun T2…");
  const [status, setStatus] = useState(opening);
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  const [pan, setPan] = useState(false);
  const [top, setTop] = useState(false);
  const [mode, setMode] = useState<Mode>("free");
  const latest = useRef({ overlay, onPick, focusPoint, pan, top, mode });
  latest.current = { overlay, onPick, focusPoint, pan, top, mode };
  const { floor, t2, gate } = view;
  const hasRoute = overlay.lines.some((path) => path.length >= 2);
  const hasTraveler = !!overlay.traveler;

  useEffect(() => {
    const abort = new AbortController();
    const fail = (reason: string) => {
      if (abort.signal.aborted) return;
      engine.current?.dispose();
      engine.current = undefined;
      setError(reason);
    };
    const start = async () => {
      setError("");
      setStatus(opening);
      const { mount } = await import("./terminal-engine");
      if (abort.signal.aborted) return;
      const instance = await mount(
        host.current!,
        dot.current!,
        { floor, t2, gate },
        abort.signal,
        (id) => latest.current.onPick?.(id),
        () => setMode("free"),
        fail,
      );
      if (abort.signal.aborted) {
        instance.dispose();
        return;
      }
      engine.current = instance;
      const state = latest.current;
      instance.update(state.overlay);
      instance.pan(state.pan);
      if (state.top) instance.top(true);
      if (state.focusPoint) instance.focus(state.focusPoint);
      else instance.mode(state.mode);
      setStatus("");
    };
    start().catch(() =>
      fail(
        tr(
          "三维地图未能打开。请重试，或切至二维地图。",
          "3D is unavailable. Retry or switch to 2D.",
        ),
      ),
    );
    return () => {
      abort.abort();
      engine.current?.dispose();
      engine.current = undefined;
    };
  }, [floor, t2, gate, attempt]);

  useEffect(() => engine.current?.update(overlay), [overlay]);
  useEffect(() => {
    // Start following when a leg is played. Manual camera controls can still take over.
    if (walking && hasTraveler) changeMode("follow");
  }, [walking, hasTraveler]);
  useEffect(() => {
    if (!focusPoint) return;
    setMode("free");
    engine.current?.focus(focusPoint);
  }, [focusPoint, floor, t2, gate]);
  useEffect(() => {
    if (
      (mode === "follow" && !hasTraveler) ||
      (mode === "route" && !hasRoute)
    ) {
      setMode("free");
      engine.current?.mode("free");
    }
  }, [hasTraveler, hasRoute, mode]);

  function changeMode(next: Mode) {
    setMode(next);
    engine.current?.mode(next);
  }
  return (
    <>
      <MapSymbols />
      <div
        ref={host}
        className="scene-host"
        aria-label="3D terminal model"
        style={error || status ? { visibility: "hidden" } : undefined}
      >
        <Traveler
          marker={dot}
          overlay={overlay}
          floor={floor}
          takeOver={() => changeMode("free")}
          ground={(x, y) => engine.current?.ground(x, y)}
        />
      </div>
      {error || status ? (
        <div className="scene-status" role="status">
          {!error && (
            <LoaderCircle className="camera-spinner" aria-hidden="true" />
          )}
          {error || status}
          {error && (
            <div className="camera-recovery">
              <button
                type="button"
                onClick={() => retry((n) => n + 1)}
                aria-label="Retry 3D"
              >
                {tr("重新加载", "Retry")}
              </button>
              {back && (
                <button type="button" onClick={back} aria-label="Return to 2D">
                  {tr("返回二维地图", "Use 2D")}
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div
          className="camera-toolbar"
          role="group"
          aria-label="3D camera"
          lang={tr("zh-CN", "en")}
        >
          {hasTraveler && (
            <button
              type="button"
              title={tr("定位所选路段", "Locate current step")}
              aria-label="Follow traveler"
              aria-pressed={mode === "follow"}
              onClick={() => changeMode(mode === "follow" ? "free" : "follow")}
            >
              <Crosshair /> <span>{tr("定位", "Locate")}</span>
            </button>
          )}
          {hasRoute && (
            <button
              type="button"
              title={tr("查看完整路线", "Full route")}
              aria-label="Fit route"
              onClick={() => changeMode("route")}
            >
              <Route /> <span>{tr("全路线", "Route")}</span>
            </button>
          )}
          <button
            type="button"
            title={tr("俯视楼层", "View from above")}
            aria-label="Top view"
            aria-pressed={top}
            onClick={() => {
              setTop(!top);
              engine.current?.top(!top);
            }}
          >
            <Layers /> <span>{tr("俯视", "Top")}</span>
          </button>
          <button
            type="button"
            title={tr("平移地图", "Pan map")}
            aria-label="Pan map"
            aria-pressed={pan || top}
            onClick={() => {
              if (top) {
                setTop(false);
                setPan(false);
                engine.current?.top(false);
                engine.current?.pan(false);
                return;
              }
              setPan(!pan);
              engine.current?.pan(!pan);
            }}
          >
            <Hand /> <span>{tr("平移", "Pan")}</span>
          </button>
          <button
            type="button"
            title={tr("放大", "Zoom in")}
            aria-label="Zoom in"
            onClick={() => engine.current?.zoom(1.3)}
          >
            <Plus />
          </button>
          <button
            type="button"
            title={tr("缩小", "Zoom out")}
            aria-label="Zoom out"
            onClick={() => engine.current?.zoom(1 / 1.3)}
          >
            <Minus />
          </button>
          <button
            type="button"
            title={tr("恢复楼层全景", "Fit floor")}
            aria-label="Reset 3D view"
            onClick={() => {
              setTop(false);
              setMode("free");
              setPan(false);
              engine.current?.zoom(0);
            }}
          >
            <Maximize />
          </button>
        </div>
      )}
    </>
  );
}
