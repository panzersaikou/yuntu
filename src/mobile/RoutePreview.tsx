import { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import { label, tr } from "../language";
import { initialLive, liveRoute, liveView } from "../t2/live";
import { time } from "../t2/trip";
import type { Journey } from "./journey";

// A read-only playhead. Give short walks as much screen time as the city trip.
// The displayed clock still follows the planned times, including queues.
export function usePreview({ leg, start, stages }: Journey) {
  const [cursor, move] = useState<number>();
  const [playing, play] = useState(false);
  const route = useMemo(
    () => liveRoute(leg, start, stages, false),
    [leg, start, stages],
  );
  const stops = useMemo(
    () => [0, ...stages.map((s) => route.indoor + s.start), route.duration],
    [route, stages],
  );
  const last = stops.length - 1;
  const position = Math.min(cursor ?? 0, last);
  const section = Math.floor(position);
  const seconds =
    section === last
      ? route.duration
      : stops[section] +
        (position - section) * (stops[section + 1] - stops[section]);
  const frame =
    cursor === undefined
      ? undefined
      : liveView({ ...initialLive(route), spent: seconds, elapsed: seconds });
  useEffect(() => {
    if (!playing || position >= last) return;
    let at = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const delta = (now - at) / 4500;
      at = now;
      if (!document.hidden)
        move((v) => (v === undefined ? undefined : Math.min(last, v + delta)));
    }, 80);
    return () => window.clearInterval(timer);
  }, [playing, position >= last, last]);
  const seek = (pos?: number, run = false) => {
    play(run);
    move(pos === undefined ? undefined : Math.max(0, Math.min(last, pos)));
  };
  return {
    frame,
    position,
    section,
    last,
    seek,
    playing: playing && position < last,
  };
}

export function PreviewPlayer({
  preview,
  origin,
  gate,
  stages,
  startLive,
  close,
}: {
  preview: ReturnType<typeof usePreview>;
  origin: string;
  gate: string;
  stages: Journey["stages"];
  startLive: () => void;
  close: () => void;
}) {
  const { frame, position, section, last, playing, seek } = preview;
  if (!frame) return null;
  const step = stages[frame.stageIndex];
  const done = position === last;
  return (
    <div className="preview-player">
      <div className="line">
        <b>
          {tr("路线预览", "Preview")} · {section + 1}/{last + 1}
        </b>
        <button onClick={close}>{tr("返回行程", "Back to trip")}</button>
      </div>
      <div className="line">
        <strong>
          {done
            ? tr("抵达 ", "Arrive at ") + gate
            : section === 0
              ? origin + " → T2"
              : step.floor + " · " + label(step.name)}
        </strong>
        <b>{time(frame.clock)}</b>
      </div>
      <div className="line playback">
        <button
          aria-label={tr("上一站", "Previous stop")}
          disabled={position === 0}
          onClick={() => seek(section - 1)}
        >
          <ChevronLeft />
        </button>
        <input
          type="range"
          aria-label={tr("预览进度", "Preview progress")}
          min={0}
          max={last}
          step="0.001"
          value={position}
          onChange={(e) => seek(+e.target.value)}
        />
        <button
          aria-label={tr("下一站", "Next stop")}
          disabled={done}
          onClick={() => seek(section + 1)}
        >
          <ChevronRight />
        </button>
      </div>
      <div className="actions">
        <button onClick={() => seek(done ? 0 : position, !playing)}>
          {done ? <RotateCcw /> : playing ? <Pause /> : <Play />}
          {done
            ? tr("重播", "Replay")
            : playing
              ? tr("暂停预览", "Pause preview")
              : tr("播放预览", "Play preview")}
        </button>
        <button className="main" onClick={startLive}>
          {tr("从起点随行", "Start live from origin")}
        </button>
      </div>
    </div>
  );
}
