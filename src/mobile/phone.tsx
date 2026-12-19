import { createRoot } from "react-dom/client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpDown,
  CarFront,
  CarTaxiFront,
  Check,
  ChevronDown,
  ChevronRight,
  Footprints,
  MapPin,
  Navigation,
  Pause,
  Pencil,
  Plane,
  PlaneTakeoff,
  Play,
  RotateCcw,
  Search,
  Send,
  Share2,
  ScanLine,
  ShieldCheck,
  Sparkles,
  TrainFront,
  Route,
  Armchair,
  ShoppingCart,
  TriangleAlert,
  CheckCircle2,
} from "lucide-react";
import {
  floors,
  gateFloor,
  lookup,
  titles,
  type Kind,
  type Floor,
  type Location,
} from "../indoor/plan";
import { icons } from "../navigation/MapSymbols";
import { Scene, type Overlay } from "../navigation/Scene";
import { FirstPerson } from "../t2/FirstPerson";
import { FloorMap } from "../t2/FloorMap";
import { CityMap } from "../t2/CityMap";
import { FacilityPreview, FacilitySearch } from "../t2/Facilities";
import { GateChange } from "./GateChange";
import { useFlightWatch } from "../t2/FlightWatch";
import { usePreview, PreviewPlayer } from "./RoutePreview";
import { TripEditor } from "./TripEditor";
import { category, skipsCoffee, stopMinutes } from "./intent";
import {
  cancelStation,
  removeVisit,
  equipmentRoute,
  finishStation,
  inventory,
  station,
} from "./equipmentRoute";
import type { Equipment } from "../t2/equipment";
import { useLive } from "../t2/live";
import {
  china,
  local,
  time as cnTime,
  point,
  timed,
  type Timed,
} from "../t2/trip";
import {
  connect,
  defaultTrip,
  changeGate,
  divert,
  end,
  journey,
  location,
  model,
  modes,
  nearest,
  points,
  scheduledStop,
  type Stop,
  type Trip,
} from "./journey";
import "../navigation/navigation.css";
import "./phone.css";

import { english, tr, label, describe, type Language } from "../language";
import { host, notifyShell, call, type ReplyInfo } from "./bridge";
import { WebConnect, serviceStatus, connectionError } from "./Connect";

type Live = ReturnType<typeof useLive>;
const time = (n: number, base = n) =>
  cnTime(n, base).replace("次日", tr("次日", "Next day"));
const mins = (s: number) => Math.ceil(s / 60) + tr(" 分钟", " min");
const transport = {
  taxi: CarTaxiFront,
  transit: TrainFront,
  driving: CarFront,
  walking: Footprints,
};
type Message = {
  by: "me" | "guide";
  text: string;
  source?: "ai" | "local";
  model?: string;
  info?: ReplyInfo;
  place?: Location;
  proposal?: {
    kind: Kind;
    minutes: number;
    delta: number;
    compare?: boolean;
    edit?: boolean;
  };
};
function ReplySource({ message }: { message: Message }) {
  const { source, model, info, proposal } = message;
  if (!source) return null;
  if (source === "local")
    return <small className="author">{tr("本机计算", "On-device")}</small>;
  const label = tr("在线 AI", "Online AI") + (model ? " · " + model : "");
  if (!info) return <small className="author">{label}</small>;
  return (
    <details className="reply-info">
      <summary>
        <small className="author">
          {label}
          {proposal && tr(" + 本机计算", " + On-device")}
        </small>
        <ChevronDown size={15} aria-hidden />
      </summary>
      <div>
        {info.provider} API{info.model && " · " + info.model}
        <br />
        {tr("请求往返 ", "Round trip ")}
        {(info.elapsedMs / 1000).toFixed(2)} s
        {info.tokens != null &&
          tr(
            " · 共 " + info.tokens + " tokens",
            " · " + info.tokens + " tokens total",
          )}
        {proposal && (
          <p>
            {tr(
              "模型识别需求，手机计算路线和时间。",
              "The model understood the request. Your phone calculated the route and timing.",
            )}
          </p>
        )}
      </div>
    </details>
  );
}
const clock = (n: number) =>
  time(n) + ":" + String(new Date(n).getSeconds()).padStart(2, "0");
const allowance = (n: number) =>
  n < 0
    ? tr("预计晚 " + mins(-n / 1000), mins(-n / 1000) + " late")
    : tr(
        "余 " + Math.floor(n / 60000) + " 分钟",
        Math.floor(n / 60000) + " min left",
      );
const node = (t: Timed) => points.get(t.stop_id ?? "");
function Player({
  live,
  jump,
  events,
}: {
  live: Live;
  jump: () => void;
  events: React.ReactNode;
}) {
  const arrived = live.phase === "arrived";
  return (
    <div className="player">
      <div className="line">
        <b className="clock">{clock(live.clock)}</b>
        {events}
        <input
          aria-label={tr("行程进度", "Trip progress")}
          type="range"
          min={0}
          max={Math.ceil(live.duration)}
          value={live.spent}
          onChange={(e) => {
            live.seek(+e.target.value);
            jump();
          }}
        />
        <select
          aria-label={tr("模拟倍速", "Clock speed")}
          value={live.speed}
          onChange={(e) => live.setSpeed(+e.target.value)}
        >
          {[1, 5, 15, 30, 60, 120].map((n) => (
            <option key={n} value={n}>
              {n}×
            </option>
          ))}
        </select>
      </div>
      <div className="actions">
        {!arrived && (
          <>
            <button onClick={live.togglePause}>
              {live.running ? <Pause /> : <Play />}
              {live.running
                ? tr("暂停时间", "Pause clock")
                : tr("继续时间", "Run clock")}
            </button>
            {live.phase === "indoor" ? (
              <button
                disabled={live.blocked}
                className="main"
                onClick={live.toggleHold}
              >
                {live.holding ? <Play /> : <Armchair />}
                {live.holding
                  ? tr("继续赶路", "Resume")
                  : tr("停留", "Stay here")}
              </button>
            ) : (
              <button
                className="main"
                onClick={() => {
                  live.seek(live.indoor);
                  jump();
                }}
              >
                {tr("进入 T2", "Enter T2")} <ChevronRight />
              </button>
            )}
          </>
        )}
        <button
          onClick={() => {
            live.end();
            jump();
          }}
        >
          {arrived ? tr("返回行程", "Back to trip") : tr("结束", "End")}
        </button>
      </div>
    </div>
  );
}

function App() {
  const [language, setLanguage] = useState<Language>(() =>
    english() ? "en" : "zh",
  );
  const [service, setService] = useState(() => ({ ...host.yuntuService }));
  const [localOnly, setLocalOnly] = useState(false);
  const [pair, pairing] = useState(false);
  const online = service.chat && !localOnly;
  const [waiting, wait] = useState(false);
  const revision = useRef(0);
  const history = useRef<{ question: string; answer: string }[]>([]);
  const lastStop = useRef<string>();
  // Same trip, new route: discard in-flight replies, retain the conversation.
  function invalidate(clear = false) {
    revision.current++;
    wait(false);
    if (clear) {
      lastStop.current = undefined;
      history.current = [];
    }
  }
  useEffect(() => {
    function sync() {
      setService({ ...host.yuntuService });
    }
    const settings = () => pairing(true);
    window.addEventListener("yuntu-settings", settings);
    window.addEventListener("yuntu-service", sync);
    sync();
    return () => {
      window.removeEventListener("yuntu-settings", settings);
      window.removeEventListener("yuntu-service", sync);
    };
  }, []);
  useEffect(() => {
    history.current = [];
    notifyShell("assistant", localOnly ? "local" : "auto");
  }, [service.chat, service.provider, localOnly]);
  function switchLanguage() {
    const next = language === "en" ? "zh" : "en";
    document.documentElement.lang = next === "en" ? "en" : "zh-CN";
    setLanguage(next);
    notifyShell("language", next);
    notify("");
    if (waiting) {
      revision.current++;
      wait(false);
      notify(
        tr(
          "语言已切换，请重新发送问题。",
          "Language changed. Please resend your question.",
        ),
      );
    }
  }
  const toggle = (
    <button
      className="lang"
      aria-label={tr("Switch to English", "切换到中文")}
      onClick={switchLanguage}
    >
      {tr("EN", "中文")}
    </button>
  );
  const connectButton = (
    <button
      className={"tag" + (online ? " connected" : "")}
      onClick={() => pairing(true)}
    >
      {online
        ? tr("在线 AI", "AI on")
        : service.checking
          ? tr("正在连接", "Checking")
          : tr("本机助手", "Local guide")}
    </button>
  );
  const [trip, setTrip] = useState(defaultTrip);
  const [stops, setStops] = useState<Stop[]>([]);
  const [tab, setTab] = useState(0),
    [edit, editing] = useState(true),
    [initial, welcome] = useState(true);
  function finishSetup() {
    editing(false);
    welcome(false);
  }
  const [manual, override] = useState<Timed[]>();
  const base = useMemo(() => journey(trip, stops), [trip, stops]);
  const { list, leg, start, cutoff } = base;
  const stages = manual ?? base.stages;
  const projected = useMemo(() => inventory(stages, Infinity).held, [stages]);
  const live = useLive(leg, start, stages, projected?.kind === "trolley");
  const spent = live.spent - live.indoor;
  const { held, stock, pending } = inventory(stages, spent);
  const atStation = !!pending && live.blocked && live.stationId === pending.id;
  const info = held?.kind === "wheelchair" ? { ...base, mps: 0.8 } : base;
  const step = stages[live.stageIndex] ?? stages[0];
  const indoor = live.active && live.phase === "indoor",
    arrived = live.active && live.phase === "arrived";
  const here = location(step, spent);
  const eta = live.active ? live.eta : start + end(stages) * 1000;
  const margin = cutoff - eta;
  const leaveBy = china(trip.leave) + margin - trip.buffer * 60000;
  const enterBy = cutoff - end(stages) * 1000 - trip.buffer * 60000;
  const [gatePreview, previewGate] = useState<{
    gate: string;
    holding: boolean;
  }>();
  function offerGate(gate = "") {
    previewGate({ gate, holding: live.holding });
    // Keep the decision at the current dot, but don't freeze the clock.
    live.setHolding(true);
  }
  function cancelGate() {
    live.setHolding(gatePreview?.holding ?? false);
    previewGate(undefined);
  }
  const late =
    margin <= 0 ||
    (!arrived && margin <= Math.max(live.active ? 5 : 0, trip.buffer) * 60000);
  const screening = stages.find((s) => s.kind === "security");
  const [selected, select] = useState<Location>();
  const [level, levelTo] = useState<Floor>();
  const [viewMode, setViewMode] = useState<"2D" | "2.5D" | "3D">("2.5D"),
    [search, find] = useState(false);
  const [area, setArea] = useState<"follow" | "city" | "inside">("follow");
  const [note, notify] = useState("");
  const [messages, say] = useState<Message[]>([]);
  const [query, write] = useState("");
  const log = useRef<HTMLDivElement>(null);
  const wasHolding = useRef(false);
  const [dragging, setDragging] = useState(false);
  const askRef = useRef<HTMLInputElement>(null);
  const preview = usePreview(base);
  const frame = preview.frame ?? live;
  const shown = preview.frame ? base.stages[frame.stageIndex] : step;
  const shownHere = preview.frame
    ? location(shown, frame.spent - frame.indoor)
    : here;
  const inTerminal = preview.frame
    ? frame.phase === "indoor" || frame.phase === "arrived"
    : indoor || arrived;
  const walking = preview.frame
    ? preview.playing && inTerminal
    : indoor && live.running && !live.holding && !live.blocked;
  const floor = level ?? shown.floor;
  const cameraView = {
    floor,
    t2: model,
    gate: floor === gateFloor(trip.gate) ? trip.gate : "",
  };
  const previewStation = !!selected && station(selected);
  const onRoute =
    (!selected || previewStation) && inTerminal && floor === shown.floor;
  const served = frame.spent - frame.indoor - shown.start - shown.walk_s;
  const city = preview.frame
    ? !inTerminal
    : area === "city" ||
      (area === "follow" && live.active && !indoor && !arrived);
  function navigate(n: number) {
    if (preview.frame) preview.seek();
    finishSetup();
    find(false);
    setTab(n);
    notifyShell("tab", String(n));
  }
  function follow() {
    select(undefined);
    levelTo(undefined);
    setArea("follow");
  }
  function openPoint(p: Location) {
    navigate(1);
    levelTo(indoor && station(p) ? undefined : p.f);
    select(p);
    setArea("inside");
  }
  const focus = useMemo(
    () =>
      selected && !(indoor && station(selected))
        ? [selected.x, 0, selected.z]
        : undefined,
    [selected, indoor],
  );
  function back() {
    if (gatePreview) cancelGate();
    else if (pair) pairing(false);
    else if (search) find(false);
    else if (edit) finishSetup();
    else if (tab === 1 && selected) follow();
    else if (tab !== 0) navigate(0);
    else return false;
    return true;
  }
  useEffect(() => {
    host.yuntuTab = (n) => {
      pairing(false);
      if (gatePreview) cancelGate();
      if (n === tab) follow();
      navigate(n);
    };
    host.yuntuBack = back;
    return () => {
      delete host.yuntuTab;
      delete host.yuntuBack;
    };
  });
  useEffect(() => {
    notifyShell("ready");
    live.setSpeed(30);
  }, []);
  useEffect(() => {
    notifyShell("setup", edit ? "open" : "done");
  }, [edit]);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => notify(""), 3300);
    return () => clearTimeout(timer);
  }, [note]);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [tab, messages]);
  useEffect(() => {
    if (!live.active) {
      setDragging(false);
      override(undefined);
      follow();
    }
  }, [live.active]);
  function reset(next: Trip) {
    invalidate(true);
    live.end();
    override(undefined);
    setTrip(next);
    say([]);
    write("");
    follow();
    navigate(0);
    if (next.gate !== trip.gate) setStops([]);
  }
  function startPreview() {
    follow();
    navigate(1);
    preview.seek(0, true);
  }
  function startTrip(inside = false) {
    if (!live.active) live.begin();
    if (inside) live.seek(live.indoor);
    follow();
    navigate(1);
  }
  const origin = label(leg.origin.name);
  const current = arrived
    ? tr("已到达 ", "At gate ") + trip.gate
    : live.blocked
      ? atStation
        ? tr("已到站 · ", "At station · ") + label(pending.name)
        : tr("安检前归还行李车", "Return your trolley before security")
      : indoor
        ? (live.holding
            ? tr("已停留 · ", "Paused · ")
            : spent < step.start + step.walk_s
              ? tr("前往 ", "Head to ")
              : "") + label(step.name)
        : live.active
          ? live.phase === "transfer"
            ? tr("换乘至 ", "Transfer to ") + label(leg.destination.name)
            : tr(
                modes[leg.travel] + "前往白云机场 T2",
                label(modes[leg.travel]) + " to Baiyun T2",
              )
          : tr(origin + "出发", "Leave from " + origin);
  const suggestion = arrived
    ? tr("请核对现场航显和登机通知", "Check the displays for boarding updates.")
    : live.blocked
      ? atStation
        ? tr(
            "请在地图确认取还，或跳过此站。",
            "Confirm the handover on the map or skip this stop.",
          )
        : tr(
            "打开取还点并确认归还，再继续前进",
            "Select a trolley station and confirm your return to continue.",
          )
      : indoor
        ? step.floor + " · " + describe(step)
        : live.active
          ? time(start) +
            tr(" 进入航站楼 · ", " at the terminal · ") +
            label(leg.destination.name)
          : tr(
              "为预留 " +
                trip.buffer +
                " 分钟，建议最晚 " +
                time(leaveBy, china(trip.leave)) +
                " 出发",
              "Leave by " +
                time(leaveBy, china(trip.leave)) +
                " to keep a " +
                trip.buffer +
                "-minute buffer.",
            );
  function applyRoute(next: Timed[], holdHere = false) {
    invalidate();
    live.anchor(next, live.spent, holdHere);
    override(next);
    follow();
  }
  const flightWatch = useFlightWatch({
    active: live.active,
    clock: live.clock,
    eta,
    cutoff,
    gate: trip.gate,
    arrived,
    buffer: trip.buffer,
    busy: !!gatePreview || dragging,
    listening: tab === 2,
    ask: () => navigate(2),
    apply: (event) => {
      if (event.kind === "gate") {
        if (live.clock >= cutoff)
          throw Error(
            tr(
              "已过截止，请先核实新截止时间。",
              "Confirm a revised boarding cutoff first.",
            ),
          );
        const next = changeGate(
          trip,
          event.gate,
          stages,
          live.stageIndex,
          spent,
          projected?.kind === "wheelchair" ? 0.8 : base.mps,
          projected?.kind,
        );
        if (!next)
          throw Error(
            tr("没有找到可通行的路线。", "No accessible route found."),
          );
        applyRoute(next, live.holding);
        setTrip({ ...trip, gate: event.gate });
      } else {
        invalidate();
        // A later cutoff changes available time, not walking history.
        setTrip({ ...trip, cutoff: local(cutoff + event.minutes * 60000) });
      }
      say((prev) =>
        prev.map((m) => (m.proposal ? { ...m, proposal: undefined } : m)),
      );
    },
  });
  function drag(x: number, z: number) {
    setDragging(false);
    const path = connect(step.floor, here, [x, z]);
    if (
      !path ||
      live.blocked ||
      (["security", "customs", "border", "screen"].includes(step.kind) &&
        spent >= step.start + step.walk_s)
    ) {
      live.setHolding(wasHolding.current);
      notify(
        tr(
          "请在当前可通行区域内移动，不能跳过查验。",
          "Stay in the current area. Checkpoints cannot be skipped.",
        ),
      );
      return;
    }
    applyRoute(divert(stages, live.stageIndex, spent, path, info.mps), true);
    notify(
      tr(
        "已停在新位置，点「继续赶路」出发。",
        "Stopped at the new location. Tap Resume to continue.",
      ),
    );
  }
  const markers = stages.filter(
    (s) => s.floor === floor && s.kind !== "relocate",
  );
  const overlay: Overlay = {
    pins: markers
      .filter((s) => s.stop_id)
      .map((s) => ({
        name: s.name,
        id: "poi:" + s.stop_id,
        point: point(s.path_xz.at(-1)!),
        priority: s === shown ? 9 : 2,
      })),
    lines: markers
      .filter((s) => s.path_xz.length > 1)
      .map((s) => s.path_xz.map(point)),
    highlighted: shown.floor === floor ? shown.path_xz.map(point) : [],
    equipment: { counts: stock, carrying: held?.kind },
    traveler:
      inTerminal && floor === shown.floor ? point(shownHere) : undefined,
    ...(indoor && floor === step.floor && !live.blocked
      ? {
          onDragStart: () => {
            setDragging(true);
            wasHolding.current = live.holding;
            live.setHolding(true);
          },
          onDragCancel: () => {
            setDragging(false);
            live.setHolding(wasHolding.current);
          },
          onDrop: drag,
        }
      : {}),
  };
  if (selected && selected.f === floor)
    overlay.pins.unshift({
      name: selected.name,
      id: "poi:" + selected.id,
      priority: 20,
      point: [selected.x, 0, selected.z],
    });
  function pick(id: string) {
    const p = points.get(id.replace(/^poi:/, ""));
    if (p) openPoint(p);
  }
  function routeTo(p: Location) {
    return equipmentRoute(
      trip,
      stages,
      live.stageIndex,
      spent,
      p,
      live.blocked,
    );
  }
  function bestStation(kind: Kind) {
    return model.points
      .filter((p) => p.kind === kind)
      .flatMap((p) => {
        const result = routeTo(p);
        return result ? [{ p, eta: result.eta }] : [];
      })
      .sort((a, b) => a.eta - b.eta)[0];
  }
  function returnPoint() {
    if (!held) return;
    const nearest = bestStation(held.kind);
    if (nearest) openPoint(nearest.p);
    else
      notify(
        tr(
          "当前没有可达的归还点，请咨询工作人员。",
          "No return station is reachable here. Please ask staff for assistance.",
        ),
      );
  }
  const equipment: Equipment = {
    counts: stock,
    held,
    busy: false,
    error: "",
    notice: !live.active
      ? tr(
          "选择后将从 T2 入口开始 Live。",
          "Start Live at the T2 entrance to reach this station.",
        )
      : "",
    refresh: () => notify(tr("库存已更新", "Inventory refreshed")),
    indoor: !live.active || indoor,
    target: pending?.id,
    arrived: atStation,
    visit(p) {
      if (live.active && !indoor) return;
      if (pending) return openPoint(pending);
      const next = routeTo(p);
      if (!next) {
        notify(
          tr(
            "当前无法到达该站，请在助手中查找可达的取还点。",
            "This station is unreachable. Ask the assistant for a reachable station.",
          ),
        );
        return;
      }
      if (!live.active) {
        invalidate();
        startTrip(true);
        live.anchor(next.stages, live.indoor, false);
        override(next.stages);
      } else {
        applyRoute(next.stages);
        navigate(1);
      }
      notify(
        tr(
          "已加入取还点，到站后请确认。",
          "Station added. Confirm when you arrive.",
        ),
      );
    },
    confirm(p) {
      if (
        !atStation ||
        p.id !== pending.id ||
        (held ? held.kind !== p.kind : !stock[p.id])
      )
        return;
      const next = finishStation(stages, live.stageIndex, spent, p);
      if (!next) return;
      applyRoute(next);
      notify(
        held
          ? tr(
              "已归还，本站库存已更新。",
              "Equipment returned. Station stock updated.",
            )
          : tr("已领取，换层将使用直梯。", "Picked up. Your route uses lifts."),
      );
    },
    skip() {
      if (!pending) return;
      const next = cancelStation(stages, live.stageIndex, spent, info.mps);
      if (!next) return;
      applyRoute(next);
      notify(
        tr(
          "已取消取还，库存不变。",
          "Handover cancelled. Inventory unchanged.",
        ),
      );
    },
  };
  function closest(kind: Kind) {
    if (
      indoor &&
      ["security", "screen", "customs", "border"].includes(step.kind) &&
      spent >= step.start + step.walk_s
    )
      return;
    return nearest(kind, step.floor, here, stock);
  }
  function candidate(kind: Kind, minutes: number) {
    const urgent = kind === "pharmacy" || kind === "wc";
    if (indoor) {
      let index = live.stageIndex,
        offset = spent;
      let hit = closest(kind);
      if (!hit && urgent) {
        // At the curb, the first legal route may start just inside the
        // entrance. Retain the scan, then divert before the check-in desk.
        const screen = stages.findIndex(
          (s) => s.kind === "screen" && s.end > spent,
        );
        const next = stages[screen + 1];
        if (screen >= 0 && next) {
          index = screen + 1;
          offset = next.start;
          hit = nearest(kind, next.floor, next.path_xz[0], stock);
        }
      }
      if (hit && !live.blocked) {
        const { place, path, meters } = hit;
        return {
          p: place,
          approach: Math.ceil(meters / info.mps) + offset - spent,
          entry: index !== live.stageIndex,
          delta: 2 * Math.ceil(meters / info.mps) + minutes * 60,
          apply: () =>
            applyRoute(
              divert(stages, index, offset, path, info.mps, {
                id: place.id,
                minutes,
              }),
            ),
        };
      }
    } else if (!arrived) {
      const stop = scheduledStop(kind, trip, minutes);
      if (stop) {
        const rest = stops.filter((v) => v.id !== stop.id);
        const next = urgent ? [stop, ...rest] : [...rest, stop];
        const path = journey(trip, next, held?.kind).stages;
        if (path.some((s) => s.stop_id === stop.id))
          return {
            p: points.get(stop.id)!,
            entry: false,
            approach: undefined,
            delta: end(path) - end(stages),
            apply: () => {
              invalidate();
              setStops(next);
              override(undefined);
            },
          };
      }
    }
  }
  // Only an optional visit can be resized. Never skip checkpoints or rewind
  // a service that has already started.
  function editVisit(visit: Timed | undefined, minutes: number) {
    const p = visit?.stop_id && points.get(visit.stop_id);
    if (
      !visit ||
      !p ||
      !p.optional ||
      arrived ||
      (!minutes && p.kind !== "cafe")
    )
      return;
    const updated = stops.flatMap((s) =>
      s.id !== p.id ? [s] : minutes ? [{ ...s, minutes }] : [],
    );
    const next = !indoor
      ? journey(trip, updated, held?.kind).stages
      : !minutes
        ? removeVisit(
            stages,
            live.stageIndex,
            spent,
            info.mps,
            stages.indexOf(visit),
          )
        : timed(
            stages.map((s) =>
              s === visit
                ? {
                    ...s,
                    service_s: Math.max(
                      minutes * 60,
                      spent - s.start - s.walk_s,
                    ),
                  }
                : s,
            ),
          );
    if (!next) return;
    return {
      p,
      delta: end(next) - end(stages),
      apply: () => {
        if (indoor) applyRoute(next, live.holding);
        else {
          invalidate();
          setStops(updated);
          override(undefined);
        }
      },
    };
  }
  // A model response can arrive several walking steps after the question.
  const latestCandidate = useRef(candidate);
  latestCandidate.current = candidate;
  async function speak(raw: string) {
    const text = raw.trim();
    if (!text) return;
    const prev = messages.at(-1)?.proposal;
    const extend = /不够|不完|更久|not enough|longer|more time/i.test(text);
    const remaining = stages.filter((s) => s.stop_id && s.end > spent);
    const recent = remaining.find((s) => s.stop_id === lastStop.current);
    const recentKind = recent?.stop_id
      ? points.get(recent.stop_id)?.kind
      : undefined;
    const durationReply =
      extend ||
      /^(?:改成|改为|我(?:要|需要)|停留|留|换成|make (?:that|it)|I need|stay(?: for)?)?\s*\d+\s*(分钟|min(?:utes?)?)\s*[吧。.!]?$/i.test(
        text,
      );
    const mentioned = category(text);
    const checkingVisit =
      recent &&
      mentioned === recentKind &&
      !durationReply &&
      /刚(?:刚|才)|已安排|刚加|刚选|刚定|just added|already scheduled|scheduled stop/i.test(
        text,
      );
    const kind = checkingVisit
      ? undefined
      : (mentioned ?? (durationReply ? (prev?.kind ?? recentKind) : undefined));
    if (waiting && !kind) return;
    const request = ++revision.current;
    const ref = text
      .match(/[ab]\s*\d{2,3}/i)?.[0]
      .replace(/\s/g, "")
      .toUpperCase();
    const gate = ref && lookup(ref);
    const thread: Message[] = [...messages.slice(-38), { by: "me", text }];
    say(thread);
    write("");
    askRef.current?.blur();
    let replyModel: string | undefined;
    let replyInfo: ReplyInfo | undefined;
    const answer = (
      message: string,
      place?: Location,
      proposal?: Message["proposal"],
      source: "ai" | "local" = "local",
    ) => {
      if (revision.current !== request) return;
      wait(false);
      say([
        ...thread,
        {
          by: "guide",
          text: message,
          place,
          proposal,
          source,
          model: replyModel,
          info: replyInfo,
        },
      ]);
    };
    if (checkingVisit && !online)
      return answer(
        recent.floor +
          " · " +
          label(recent.name) +
          " · " +
          mins(recent.service_s),
      );
    const reviewEdit = (visit: Timed, minutes: number) => {
      const edit = editVisit(visit, minutes);
      if (!edit)
        return answer(
          tr(
            "暂时无法更改这一站，原路线保留。",
            "I couldn't change this stop. Your route is unchanged.",
          ),
        );
      const { p, delta } = edit;
      const name = label(p.name);
      return answer(
        minutes
          ? tr(
              "把" + name + "的停留改为 " + minutes + " 分钟？",
              "Change the stop at " + name + " to " + minutes + " min?",
            )
          : tr(
              "取消" + name + "，保留其余行程？",
              "Skip " + name + " and keep the rest of your trip?",
            ),
        p,
        { kind: p.kind, minutes, delta, edit: true },
      );
    };
    if (
      kind !== "wc" &&
      kind !== "pharmacy" &&
      (skipsCoffee(text) ||
        (prev?.kind === "cafe" &&
          /^(?:跳过|算了|取消|skip|cancel|never mind)[!.。]?$/i.test(text)))
    ) {
      const coffee = remaining.find((s) => s.kind === "cafe");
      return coffee
        ? reviewEdit(coffee, 0)
        : answer(
            tr(
              "行程中没有安排咖啡，继续按原路线走。",
              "No coffee stop is scheduled. Keep following your route.",
            ),
          );
    }
    if (recent && kind && kind === recentKind && durationReply && !prev) {
      return reviewEdit(
        recent,
        extend
          ? Math.min(90, Math.ceil(recent.service_s / 60) + 5)
          : stopMinutes(text, kind),
      );
    }
    if (
      !kind &&
      gate &&
      /更换|换到|换成|换口|改成|改到|改为|切换|change|switch|moved|reassign/i.test(
        text,
      )
    ) {
      if (gate.ref === trip.gate)
        return answer(tr("已经是当前登机口。", "That is already your gate."));
      if (gate.ref[0] !== trip.gate[0])
        return answer(
          tr(
            "国内与国际区域不能直接换口，请重新核对航班。",
            "You cannot change between domestic and international areas. Check your flight details.",
          ),
        );
      if (live.active && live.clock < cutoff) {
        answer(
          tr("请确认新的登机口。", "Review the new gate before confirming."),
        );
        offerGate(gate.ref);
        return;
      }
      return answer(
        tr("请在行程页调整航班信息。", "Edit your flight on the Trip page."),
      );
    }
    if (
      !kind &&
      !live.active &&
      /最[迟晚].*(?:到|进|入).*(机场|T2|楼)|latest.*(?:arrive|enter|reach|airport|terminal)/i.test(
        text,
      )
    ) {
      const entry = time(enterBy, china(trip.leave));
      return answer(
        tr(
          "按本次路线，最晚 " +
            entry +
            " 从 " +
            leg.entry +
            " 进入 T2，已留出 " +
            trip.buffer +
            " 分钟缓冲。值机截止请另行确认。",
          "Enter T2 via " +
            leg.entry +
            " by " +
            entry +
            " to keep your " +
            trip.buffer +
            " min buffer. Confirm the check-in deadline separately.",
        ),
      );
    }
    if (kind === "wheelchair" || kind === "trolley") {
      if (arrived)
        return answer(tr("本次行程已结束。", "This trip is complete."));
      if (pending)
        return answer(
          label(pending.name) +
            tr(" · 到站后请确认取还。", " · Confirm at the station."),
          pending,
        );
      if (held && held.kind !== kind)
        return answer(
          tr(
            "请先归还正在使用的设备。",
            "Return your current equipment first.",
          ),
        );
      const best = bestStation(kind);
      if (!best)
        return answer(
          tr(
            "当前位置没有可达的取还点，请联系现场工作人员。",
            "No station is reachable from here. Ask airport staff for assistance.",
          ),
        );
      const { p, eta } = best;
      return answer(
        p.f +
          " · " +
          label(p.name) +
          " · " +
          mins(eta - Math.max(0, spent)) +
          (held
            ? tr("，到站后确认归还。", " · Confirm return at the station.")
            : tr(
                "，示例库存 " + stock[p.id] + " 件，到站后确认领取。",
                " · " +
                  stock[p.id] +
                  " available in the demo. Confirm pickup on arrival.",
              )),
        p,
      );
    }
    if (kind === "duty" && !trip.gate.startsWith("A"))
      return answer(
        tr(
          "免税区在国际出发安检后。当前国内航班无法到达。",
          "Duty free is after international security and unavailable for this domestic flight.",
        ),
      );
    const offerStop = (kind: Kind, requested?: number | null) => {
      const source = requested === undefined ? "local" : "ai";
      const minutes =
        requested ??
        (prev && prev.kind === kind && extend
          ? Math.min(90, prev.minutes + 5)
          : stopMinutes(text, kind));
      if (
        prev?.edit &&
        kind === prev.kind &&
        durationReply &&
        recent?.kind === kind
      )
        return reviewEdit(recent, minutes);
      const notice =
        kind === "pharmacy"
          ? tr(
              "紧急情况请立即拨打 120 或向工作人员求助，不要等待导航。以下为示意点。",
              "For emergencies in China, call 120 or get help from staff now. Do not wait for directions. This is a demo. ",
            )
          : "";
      const option = latestCandidate.current(kind, minutes);
      if (!option)
        return answer(
          notice +
            tr(
              "当前没有合适的同区停留点，请就近咨询工作人员。也可在地图中搜索其他楼层。",
              "No suitable stop is reachable in this area. Ask nearby staff or search the map for other floors.",
            ),
        );
      const { p, delta } = option;
      if (
        kind === "cafe" &&
        requested == null &&
        !extend &&
        !/\d+\s*(分|min)|半小时|half an hour/i.test(text) &&
        !stages.some((s) => s.kind === "cafe" && s.end > spent)
      ) {
        return answer(
          p.f +
            " · " +
            label(p.name) +
            tr(
              "。点选时长后再确认，已计入绕路时间。",
              " · Pick a duration to review. The detour is included.",
            ),
          p,
          { kind, minutes, delta, compare: true },
          source,
        );
      }
      return answer(
        notice +
          (option.entry
            ? tr("入楼初检后先去", "After entry screening, go first to ")
            : "") +
          p.f +
          " · " +
          label(p.name) +
          (option.approach !== undefined
            ? " · " +
              tr(
                "约 " + mins(option.approach) + " 到达",
                mins(option.approach) + " away",
              )
            : "") +
          tr("，停留 " + minutes + " 分钟。", " · " + minutes + " min stop. ") +
          (margin - delta * 1000 < trip.buffer * 60000
            ? tr(
                "时间紧张，建议优先处理必要事项。",
                "Time is tight. Prioritise essential stops. ",
              )
            : "") +
          tr("确认后才会更改行程。", "Confirm to change your trip."),
        p,
        { kind, minutes, delta },
        source,
      );
    };
    if (kind) return offerStop(kind);
    if (
      gate &&
      (!online ||
        /哪里|在哪|哪层|几楼|几层|位置|^\s*[ab]\s*\d{2,3}\s*$|where|floor|level|locate/i.test(
          text,
        ))
    )
      return answer(
        tr(gate.ref + " 位于 ", "Gate " + gate.ref + " is on ") +
          gate.floor +
          " · " +
          label(titles[gate.floor]) +
          tr("。", "."),
        points.get("gate" + gate.ref),
      );
    let failure = "";
    if (online) {
      wait(true);
      const describeStep = (s: Timed) => ({
        name: label(s.name).slice(0, 96),
        kind: s.kind,
        floor: s.floor,
        to: s.next_floor || undefined,
        minutes: Math.round(s.service_s / 60),
      });
      const result = await call("ask", {
        route: remaining.slice(0, 18).map(describeStep),
        recent_stop: recent && describeStep(recent),
        progress: !live.active
          ? "planned"
          : !indoor
            ? live.phase
            : spent < step.start + step.walk_s
              ? "approaching"
              : "at_stop",
        language,
        question: text,
        history: history.current,
        gate: trip.gate,
        floor: step.floor,
        stage: indoor ? step.kind : live.active ? live.phase : "planned",
        live: live.active,
        mode: leg.travel,
        checked_in:
          trip.online ||
          (live.active &&
            stages.some((s) => s.kind === "checkin" && spent >= s.end)),
        bag_drop: trip.bag,
        clock: time(live.clock),
        eta: time(eta),
        cutoff: time(cutoff),
        margin_min: Math.floor(margin / 60000),
        buffer_min: trip.buffer,
      });
      if (request !== revision.current) return;
      if (result.status === 200) {
        replyModel = result.model;
        replyInfo = result.info;
        if (result.preview) {
          if (checkingVisit)
            return answer(
              recent.floor +
                " · " +
                label(recent.name) +
                " · " +
                mins(recent.service_s),
            );
          return offerStop(result.preview.kind, result.preview.minutes);
        }
        history.current = [
          ...history.current.slice(-3),
          { question: text, answer: result.answer },
        ];
        return answer(result.answer, undefined, undefined, "ai");
      }
      failure = connectionError(result.status) + " ";
    }
    if (
      /来得及|多久|时间|赶|晚|剩|还要|改签|mak(e|ing) (it|my|the)|enough|late|time|how long|miss|rebook/i.test(
        text,
      )
    ) {
      const estimate = time(eta, china(trip.leave));
      return answer(
        failure +
          tr(
            "预计 " +
              estimate +
              " 到 " +
              trip.gate +
              "，" +
              allowance(margin) +
              "。",
            "Gate " +
              trip.gate +
              " ETA " +
              estimate +
              " · " +
              allowance(margin) +
              ". ",
          ) +
          (margin <= 0
            ? tr(
                "请联系航司确认能否改签。",
                "Ask your airline about rebooking.",
              )
            : late
              ? tr(
                  "建议减少停留，优先前往登机口。",
                  "Skip optional stops and head to your gate.",
                )
              : tr(
                  "已留出 " + trip.buffer + " 分钟缓冲。",
                  "Your " + trip.buffer + " min buffer is covered.",
                )),
      );
    }
    if (/下一步|去哪|怎么走|路线|next|where|route|directions/i.test(text))
      return answer(
        failure + current + tr("。", ". ") + suggestion,
        indoor ? node(step) : undefined,
      );
    answer(
      failure +
        tr(
          "本机助手支持查登机口、下一步、时间余量和加一站。试试“安检后喝咖啡 10 分钟”或“B155 在几楼”。",
          "I can check gates, the next step or your time left. Try “Add coffee for 10 min” or “Which floor is B155?”",
        ),
    );
  }

  function confirm(msg: Message) {
    const { kind, minutes, edit } = msg.proposal!;
    const option = edit
      ? editVisit(
          stages.find((s) => s.stop_id === msg.place?.id && s.end > spent),
          minutes,
        )
      : candidate(kind, minutes);
    if (!option || option.p.id !== msg.place?.id) {
      notify(
        tr(
          "位置已变化，请重新询问。",
          "Your position has changed. Please ask again.",
        ),
      );
      return;
    }
    if (
      kind === "cafe" &&
      minutes > 0 &&
      (margin - option.delta * 1000 <= 0 ||
        (margin - option.delta * 1000 < trip.buffer * 60000 &&
          margin - msg.proposal!.delta * 1000 >= trip.buffer * 60000))
    ) {
      if (margin - option.delta * 1000 <= 0)
        notify(
          tr(
            "预计赶不上登机，请跳过咖啡。",
            "Skip coffee to avoid missing boarding.",
          ),
        );
      else
        speak(
          tr(
            "加一站咖啡 " + minutes + " 分钟",
            "Add coffee for " + minutes + " min",
          ),
        );
      return;
    }
    option.apply();
    lastStop.current = minutes ? option.p.id : undefined;
    say([
      ...messages,
      {
        by: "guide",
        text: edit
          ? minutes
            ? tr(
                option.p.name + "已改为停留 " + minutes + " 分钟。",
                "Updated " + label(option.p.name) + " to " + minutes + " min.",
              )
            : tr("已取消咖啡停留。", "Coffee stop removed.")
          : tr(
              "已将 " + option.p.name + " 加入路线。",
              "Added " + label(option.p.name) + " to your route.",
            ),
      },
    ]);
    navigate(live.active ? 1 : 0);
    notify(tr("已更新行程", "Trip updated"));
  }
  function share() {
    notifyShell(
      "share",
      [
        tr("云途 · 白云机场 T2", "Yuntu · Baiyun Airport T2"),
        trip.flight + "  " + trip.gate + " · " + gateFloor(trip.gate),
        time(china(trip.leave)) +
          tr(" 从" + origin + "出发  ", " from " + origin + " · ") +
          label(modes[leg.travel]),
        tr(
          "预计 " + time(eta, china(trip.leave)) + " 到登机口",
          "Gate ETA " + time(eta, china(trip.leave)),
        ) +
          "  ·  " +
          allowance(margin),
        tr(
          "示例行程，请以机场现场为准",
          "Sample trip. Check airport displays.",
        ),
      ].join("\n"),
    );
  }
  const guide = (
    <section className="now">
      <div className="line">
        <span className="eyebrow">
          {live.active
            ? tr("实时随行 · 演示", "LIVE GUIDANCE · DEMO")
            : tr("下一步", "NEXT STEP")}
        </span>
        <b className={late ? "risk" : "good"}>{allowance(margin)}</b>
      </div>
      <h2>{current}</h2>
      <p>{suggestion}</p>
      {!live.active && (
        <p>
          {tr("最晚入楼", "Enter T2 by")} · {time(enterBy, china(trip.leave))} ·{" "}
          {leg.entry}
        </p>
      )}
      {late && (
        <div className="warning">
          <TriangleAlert />
          {margin <= 0
            ? tr(
                "预计赶不上，请联系航司确认改签。",
                "You may miss your flight. Ask the airline about rebooking.",
              )
            : tr(
                "时间紧张，建议减少非必要停留。",
                "Time is tight. Skip optional stops.",
              )}
        </div>
      )}
    </section>
  );
  const webSettings = pair && (
    <WebConnect
      service={service}
      online={online}
      choose={(v) => {
        invalidate();
        setLocalOnly(!v);
        pairing(false);
      }}
      close={() => pairing(false)}
    />
  );
  if (edit)
    return (
      <>
        {webSettings}
        <TripEditor
          trip={trip}
          stops={stops}
          carrying={held?.kind}
          toggle={toggle}
          initial={initial}
          paired={service.scan}
          service={service}
          close={finishSetup}
          apply={(next, visits) => {
            reset(next);
            setStops(visits);
          }}
        />
      </>
    );
  return (
    <main className="phone">
      {flightWatch.overlay}
      {tab === 0 && (
        <section className="scroll">
          <header>
            <h1>
              <i>
                <PlaneTakeoff />
              </i>
              {english() ? (
                "Yuntu"
              ) : (
                <>
                  云途 <span>Yuntu</span>
                </>
              )}
            </h1>
            <div className="headtools">
              {toggle}
              <button
                aria-label={tr("分享行程", "Share trip")}
                className="round"
                onClick={share}
              >
                <Share2 />
              </button>
            </div>
          </header>
          <div className="ticket">
            <div className="line">
              <b>
                {trip.flight || tr("我的航班", "My flight")}{" "}
                <span>
                  ·{" "}
                  {tr(
                    trip.leave.slice(5, 10).replace("-", " 月 ") + " 日",
                    new Date(
                      trip.leave.slice(0, 10) + "T12:00:00Z",
                    ).toLocaleDateString("en-GB", {
                      month: "short",
                      day: "numeric",
                      timeZone: "UTC",
                    }),
                  )}
                </span>
              </b>
              {!live.active && (
                <button
                  className="ticket-shortcut"
                  onClick={() => editing(true)}
                >
                  <ScanLine />
                  {tr("识别机票", "Scan ticket")}
                </button>
              )}
              <button
                onClick={() =>
                  live.active ? flightWatch.openEvents() : editing(true)
                }
              >
                <Pencil />
                {live.active
                  ? tr("换口 / 延误", "Gate / delay")
                  : tr("调整", "Edit")}
              </button>
            </div>
            <div className="flight">
              <div>
                <small>{tr("广州白云", "Guangzhou Baiyun")}</small>
                <strong>CAN</strong>
              </div>
              <div className="skyline">
                <Plane />
              </div>
              <div>
                <small>
                  {gateFloor(trip.gate)} {tr("登机口", "Gate")}
                </small>
                <strong>{trip.gate}</strong>
              </div>
            </div>
            <div className="times">
              {[
                [tr("出发", "Leave"), china(trip.leave)],
                [tr("预计到登机口", "Gate ETA"), eta],
                [tr("登机截止", "Gate closes"), cutoff],
              ].map(([n, t]) => (
                <div key={n}>
                  <small>{n}</small>
                  <b>{time(+t, china(trip.leave))}</b>
                </div>
              ))}
            </div>
          </div>
          <div className="sheet next">
            {guide}
            <div className="actions trip-modes">
              {!live.active && (
                <button onClick={startPreview}>
                  <Play />
                  {tr("路线预览", "Preview")}
                </button>
              )}
              <button className="primary" onClick={() => startTrip()}>
                <Navigation />
                {live.active
                  ? tr("回到随行", "Back to Live")
                  : tr("实时随行", "Live guidance")}
              </button>
            </div>
            {!indoor && !arrived && (
              <button className="start-t2" onClick={() => startTrip(true)}>
                {tr("从机场开始随行", "Start at T2")}
                <ChevronRight />
              </button>
            )}
            {screening && (
              <div className="phone-traffic">
                <div className="line">
                  <b>
                    {tr("模拟安检", "Security")} · {mins(screening.service_s)}
                  </b>
                  <div
                    role="group"
                    className="segments"
                    aria-label={tr("模拟客流", "Simulated traffic")}
                  >
                    {[false, true].map((busy) => (
                      <button
                        key={String(busy)}
                        disabled={live.active}
                        aria-pressed={trip.busy === busy}
                        onClick={() => {
                          if (!live.active && busy !== trip.busy)
                            reset({ ...trip, busy });
                        }}
                      >
                        {busy ? tr("繁忙", "Busy") : tr("常规", "Normal")}
                      </button>
                    ))}
                  </div>
                </div>
                <small>
                  {tr(
                    "按费城机场（PHL）历史差值模拟，含安检办理时间。",
                    "Based on historical PHL wait differences. Includes screening time.",
                  )}
                </small>
              </div>
            )}
          </div>
          <button className="prompt" onClick={() => navigate(2)}>
            <Sparkles />
            {tr("告诉行程助手你的需求", "Ask Yuntu about your trip")}
            <ChevronRight />
          </button>
          <div className="section-heading">
            <h3>{tr("到机场", "Getting there")}</h3>
            <button disabled={live.active} onClick={() => editing(true)}>
              {origin}
              <ChevronDown />
            </button>
          </div>
          <div className="choices">
            {list.map((o) => {
              const Icon = transport[o.travel];
              return (
                <button
                  key={o.travel}
                  aria-pressed={leg.travel === o.travel}
                  disabled={live.active}
                  onClick={() => reset({ ...trip, travel: o.travel })}
                >
                  <Icon />
                  {label(modes[o.travel])}
                  <strong>{mins(o.duration_s)}</strong>
                </button>
              );
            })}
          </div>
          <button
            className="line row-button"
            onClick={() => {
              setArea("city");
              navigate(1);
            }}
          >
            <span>
              <Route />
              {tr("查看市区路线", "See city route")}
            </span>
            <ChevronRight />
          </button>
          <div className="section-heading">
            <h3>{tr("航站楼内", "Inside T2")}</h3>
            <span>
              {mins(end(stages))} ·{" "}
              {Math.round(stages.reduce((n, s) => n + s.distance_m, 0))}
              {tr(" 米", " m")}
            </span>
          </div>
          <div className="sheet timeline">
            {stages.map((s, i) => {
              if (!s.stop_id) return null;
              const Icon = icons[node(s)?.kind ?? (s.kind as Kind)] ?? MapPin,
                elapsed = live.active && spent >= s.end && !station(s);
              return (
                <button
                  className={elapsed ? "done" : ""}
                  key={i}
                  onClick={() => openPoint(node(s)!)}
                >
                  <span>
                    {time(
                      start +
                        s.start * 1000 +
                        (elapsed ? 0 : eta - start - end(stages) * 1000),
                      china(trip.leave),
                    )}
                  </span>
                  {elapsed ? <CheckCircle2 /> : <Icon />}
                  <div>
                    <b>{label(s.name)}</b>
                    <small>
                      {s.floor} ·{" "}
                      {s.next_floor
                        ? tr("前往 ", "To ") + s.next_floor
                        : mins(s.end - s.start)}
                    </small>
                  </div>
                  <ChevronRight />
                </button>
              );
            })}
          </div>
          {!!stops.length && !live.active && (
            <button
              className="row-button"
              onClick={() => {
                setStops([]);
                invalidate(true);
                say([]);
              }}
            >
              {tr(
                "取消可选停留并重新计算",
                "Remove extra stops and recalculate",
              )}
            </button>
          )}
          <p className="hint">
            {tr(
              "演示行程 · 路线、排队与耗时均为估算。请核对航司和机场通知。",
              "Demo trip. Routes, queues and times are estimates. Check airline and airport updates.",
            )}
          </p>
        </section>
      )}
      {tab === 1 && (
        <section className="map-page">
          <div className="map-head">
            <button
              className="map-scope"
              onClick={() => {
                if (preview.frame) return preview.seek(city ? 1 : 0);
                select(undefined);
                setArea(city ? "inside" : "city");
              }}
            >
              <ArrowUpDown />
              {city ? tr("全程", "City") : tr("白云 T2", "Baiyun T2")}
            </button>
            {!city && (
              <div
                className="segments"
                role="group"
                aria-label={tr("地图视角", "Map view")}
              >
                {(["2D", "2.5D", "3D"] as const).map((v) => (
                  <button
                    key={v}
                    aria-label={
                      v === "3D" ? tr("3D 第一人称", "3D first person") : v
                    }
                    aria-pressed={viewMode === v}
                    onClick={() => setViewMode(v)}
                  >
                    {v}
                  </button>
                ))}
              </div>
            )}
            {toggle}
            <button
              className="round"
              aria-label={tr("查找机场设施", "Find facilities")}
              onClick={() => {
                preview.seek();
                find(true);
              }}
            >
              <Search />
            </button>
          </div>
          {!city && (
            <div className="levels">
              {floors.map((f) => (
                <button
                  key={f}
                  data-route={stages.some((s) => s.floor === f)}
                  aria-pressed={f === floor}
                  onClick={() => {
                    preview.seek();
                    levelTo(f);
                    select(undefined);
                  }}
                >
                  {f}
                </button>
              ))}
            </div>
          )}
          <div className="stage" key={language}>
            {city ? (
              <CityMap
                leg={leg}
                gate={trip.gate}
                progress={
                  live.active || preview.frame
                    ? frame.outdoorProgress
                    : undefined
                }
                onEnter={() =>
                  preview.frame ? preview.seek(1) : setArea("inside")
                }
              />
            ) : viewMode === "3D" ? (
              <FirstPerson
                stages={stages}
                index={onRoute ? frame.stageIndex : -1}
                progress={onRoute ? frame.progress : 0}
                floor={floor}
                position={
                  selected && !onRoute
                    ? [selected.x, selected.z]
                    : onRoute
                      ? shownHere
                      : undefined
                }
                gate={trip.gate}
                simTime={(frame.clock - china(trip.leave)) / 1000}
                serviceProgress={
                  onRoute &&
                  frame.phase === "indoor" &&
                  served >= 0 &&
                  shown.service_s
                    ? Math.min(1, served / shown.service_s)
                    : undefined
                }
                view={cameraView}
                overlay={overlay}
                onFail={(message) => {
                  setViewMode("2D");
                  notify(
                    message ||
                      tr(
                        "3D 暂不可用，已切回平面图。",
                        "3D is unavailable. Switched to 2D.",
                      ),
                  );
                }}
              />
            ) : viewMode === "2D" ? (
              <FloorMap
                floor={floor}
                model={model}
                overlay={overlay}
                onPick={pick}
                focusPoint={focus}
                walking={walking}
              />
            ) : (
              <Scene
                view={cameraView}
                overlay={overlay}
                onPick={pick}
                focusPoint={focus}
                walking={walking}
                back={() => setViewMode("2D")}
              />
            )}
            {!city && viewMode !== "3D" && (
              <div className="caption">© OpenStreetMap contributors</div>
            )}
            {selected && (
              <FacilityPreview
                location={selected}
                equipment={equipment}
                close={() => select(undefined)}
              />
            )}
          </div>
          <div className="dock">
            {preview.frame ? (
              <PreviewPlayer
                preview={preview}
                origin={origin}
                gate={trip.gate}
                stages={base.stages}
                startLive={() => startTrip()}
                close={() => navigate(0)}
              />
            ) : (
              <>
                {live.active && (
                  <b className="live-badge">
                    {tr("实时随行 · 演示", "Live guidance · Demo")}
                  </b>
                )}
                <button className="next-action" onClick={follow}>
                  <div>
                    <strong>
                      {live.active
                        ? current
                        : city
                          ? origin + tr(" → 广州白云 T2", " → Baiyun T2")
                          : floor + " · " + label(titles[floor])}
                    </strong>
                    <small>
                      {trip.gate} · {time(eta, china(trip.leave))}
                      {tr(" 抵达 ", " ETA ")}·{" "}
                      <b className={late ? "risk" : "good"}>
                        {allowance(margin)}
                      </b>
                    </small>
                  </div>
                  <Navigation />
                </button>
                {atStation && (
                  <div className="actions">
                    <button
                      className="main"
                      onClick={() => equipment.confirm(pending)}
                    >
                      <Check />
                      {held
                        ? tr("确认归还", "Return here")
                        : tr("确认领取", "Pick up here")}
                    </button>
                    <button onClick={equipment.skip}>
                      {tr("跳过", "Skip")}
                    </button>
                  </div>
                )}
                {indoor && pending && !atStation && (
                  <button className="tag" onClick={() => openPoint(pending)}>
                    {pending.f} ·{" "}
                    {held
                      ? tr("前往归还点", "Returning equipment")
                      : tr("前往领取点", "Collecting equipment")}
                    <ChevronRight />
                  </button>
                )}
                {indoor && held && !pending && (
                  <button
                    className={live.blocked ? "warning" : "tag"}
                    onClick={returnPoint}
                  >
                    {label(held.kind === "trolley" ? "行李车" : "轮椅")}
                    {tr("随行 · 查找归还点", " in use · Find a return station")}
                    <ChevronRight />
                  </button>
                )}
                {live.active ? (
                  <Player
                    live={live}
                    jump={follow}
                    events={flightWatch.button}
                  />
                ) : (
                  <div className="actions trip-modes">
                    <button onClick={startPreview}>
                      <Play />
                      {tr("路线预览", "Preview")}
                    </button>
                    <button className="main" onClick={() => startTrip(!city)}>
                      <Navigation />
                      {city
                        ? tr("实时随行", "Live guidance")
                        : tr("从 T2 随行", "Live from T2")}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      )}
      {tab === 2 && (
        <section className="assistant">
          <header>
            <h1>
              <i>
                <Sparkles />
              </i>
              {tr("行程助手", "Assistant")}
            </h1>
            <div className="headtools">
              {toggle}
              {connectButton}
            </div>
          </header>
          <button
            className="context"
            onClick={() => {
              follow();
              navigate(1);
            }}
          >
            {trip.gate} · {time(eta, china(trip.leave))}
            {tr(" 抵达 ", " ETA ")}
            <b className={late ? "risk" : "good"}>{allowance(margin)}</b>
            <ChevronRight />
          </button>
          {flightWatch.summary}
          <div ref={log} className="messages">
            {!online && (
              <button className="ai-status" onClick={() => pairing(true)}>
                {service.chat
                  ? tr(
                      "当前使用本机助手，点此切换到在线 AI。",
                      "Using the local guide. Tap to switch to online AI.",
                    )
                  : serviceStatus(service)}
                <ChevronRight />
              </button>
            )}
            {online && (
              <p className="hint">
                {tr(
                  "开放式提问、行程摘要和最近 4 轮在线对话会发给 " +
                    service.provider +
                    "。路线由手机计算。请勿输入隐私信息。",
                  "Open questions, your trip summary and up to 4 online turns go to " +
                    service.provider +
                    ". Routes are calculated locally. Avoid private details.",
                )}
              </p>
            )}
            <div className="bubble guide">
              {tr(
                "这趟行程有什么需要？我可以查附近设施、估算登机余量，或者帮你加一站。改路线前会先给你看预计到达时间。",
                "I can find facilities, check your time or add a stop. You’ll see the new arrival time before you confirm.",
              )}
            </div>
            {messages.map((m, i) => (
              <div key={i} className={"bubble " + m.by}>
                <ReplySource message={m} />
                {m.text}
                {m.place && (
                  <button className="where" onClick={() => openPoint(m.place!)}>
                    <MapPin />
                    {tr("地图上查看", "View on map")} <ChevronRight />
                  </button>
                )}
                {i === messages.length - 1 && m.proposal?.compare && (
                  <div className="coffee-review">
                    {[20, 5, 0].map((n) => {
                      const v = m.proposal!;
                      const delta = n ? v.delta + (n - v.minutes) * 60 : 0;
                      const left = margin - delta * 1000;
                      return (
                        <button
                          key={n}
                          disabled={n > 0 && left <= 0}
                          onClick={() => {
                            if (n)
                              speak(
                                tr(
                                  "加一站咖啡 " + n + " 分钟",
                                  "Add coffee for " + n + " min",
                                ),
                              );
                            else {
                              say([
                                ...messages,
                                {
                                  by: "guide",
                                  text: tr(
                                    "已保留原路线。",
                                    "Your current route is unchanged.",
                                  ),
                                },
                              ]);
                              follow();
                              navigate(live.active ? 1 : 0);
                            }
                          }}
                        >
                          <span>{n ? mins(n * 60) : tr("跳过", "Skip")}</span>
                          <strong>
                            {time(eta + delta * 1000, china(trip.leave))}
                          </strong>
                          <small
                            className={
                              left < trip.buffer * 60000 ? "risk" : "good"
                            }
                          >
                            {allowance(left)}
                          </small>
                        </button>
                      );
                    })}
                  </div>
                )}
                {i === messages.length - 1 &&
                  m.proposal &&
                  !m.proposal.compare && (
                    <div className="proposal">
                      {tr("预计到达", "Gate ETA")}{" "}
                      <strong>
                        {time(eta, china(trip.leave))} →{" "}
                        {time(eta + m.proposal.delta * 1000, china(trip.leave))}
                      </strong>
                      <b>{allowance(margin - m.proposal.delta * 1000)}</b>
                      <button className="primary" onClick={() => confirm(m)}>
                        {tr("确认更新", "Confirm change")} <Check />
                      </button>
                    </div>
                  )}
              </div>
            ))}
            {waiting && (
              <div className="bubble guide" role="status">
                {tr("正在询问在线 AI…", "Asking AI…")}
              </div>
            )}
          </div>
          <div className="chips">
            {online && (
              <button
                onClick={() =>
                  speak(tr("请解释登机分组的含义", "Explain boarding groups"))
                }
              >
                <Sparkles />
                {tr("问 AI · 登机分组", "Ask AI · Boarding groups")}
              </button>
            )}
            {(english()
              ? [
                  "Do I have time for coffee?",
                  "I need a restroom now",
                  "Will I make my flight?",
                  "Find first aid",
                  "What’s next?",
                  "Nearest wheelchair",
                ]
              : [
                  "来得及喝咖啡吗？",
                  "我现在想上厕所",
                  "来得及登机吗",
                  "找急救点",
                  "下一步去哪",
                  "附近的轮椅",
                ]
            ).map((q) => (
              <button key={q} onClick={() => speak(q)}>
                {q}
              </button>
            ))}
          </div>
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              speak(query);
            }}
          >
            <input
              ref={askRef}
              maxLength={320}
              value={query}
              onChange={(e) => write(e.target.value)}
              placeholder={tr("问路线、时间或设施…", "Ask about your trip…")}
              enterKeyHint="send"
            />
            <button
              aria-label={tr("发送", "Send")}
              disabled={!query.trim() || (waiting && !category(query))}
            >
              <Send />
            </button>
          </form>
        </section>
      )}
      {tab === 3 && (
        <section className="scroll mine">
          <header>
            <h1>{tr("我的", "Profile")}</h1>
            {toggle}
          </header>
          <h3>{tr("出行设置", "Trip settings")}</h3>
          <div className="sheet menu">
            <button disabled={live.active} onClick={() => editing(true)}>
              <Footprints />
              <div>
                <b>{tr("航班与个人需求", "Flight & preferences")}</b>
                <small>
                  {live.active
                    ? tr("请先结束 Live 再调整", "End Live to edit your trip")
                    : tr(
                        "步速估算、值机、托运、通行偏好",
                        "Walking pace, check-in, bags and accessibility",
                      )}
                </small>
              </div>
              <ChevronRight />
            </button>
            <button onClick={() => find(true)}>
              <ShoppingCart />
              <div>
                <b>{tr("机场设施与设备", "Facilities & equipment")}</b>
                <small>
                  {held
                    ? tr("随行中 · ", "In use · ") +
                      label(held.kind === "trolley" ? "行李车" : "轮椅")
                    : tr(
                        "搜索服务点，模拟领取和归还",
                        "Find a station, pick up or return equipment",
                      )}
                </small>
              </div>
              <ChevronRight />
            </button>
            <button onClick={share}>
              <Share2 />
              <div>
                <b>{tr("分享行程摘要", "Share trip summary")}</b>
                <small>
                  {tr(
                    "通过手机系统分享，不含个人需求",
                    "Share without personal preferences",
                  )}
                </small>
              </div>
              <ChevronRight />
            </button>
          </div>
          <h3>{tr("云途服务", "Yuntu services")}</h3>
          <div className="sheet menu">
            <button onClick={() => pairing(true)}>
              <Sparkles />
              <div>
                <b>
                  {online
                    ? tr("在线 AI", "Online AI")
                    : tr("本机助手", "Local guide")}
                </b>
                <small>
                  {service.scan
                    ? tr(
                        "可在编辑行程时识别机票",
                        "Scan tickets when editing your trip",
                      )
                    : tr("可手动填写航班信息", "Manual flight entry available")}
                </small>
              </div>
              <ChevronRight />
            </button>
            <button
              onClick={() => {
                reset(defaultTrip());
                setStops([]);
                notify(tr("已恢复示例行程", "Sample trip restored"));
              }}
            >
              <RotateCcw />
              <div>
                <b>{tr("恢复示例行程", "Reset sample trip")}</b>
                <small>
                  {tr(
                    "清除本次偏好、对话和取还记录",
                    "Clear preferences, chats and equipment",
                  )}
                </small>
              </div>
              <ChevronRight />
            </button>
          </div>
          <div className="explain">
            <ShieldCheck />
            <p>
              {tr(
                "本机演示无需登录或联网。行程、年龄和通行偏好仅保留在本次运行中，未连接真实定位或机场设备。",
                "The demo uses a simulated position and equipment. Trip settings last for this session." +
                  " Online AI is optional.",
              )}
            </p>
          </div>
          <p className="hint">
            {tr(
              "Yuntu 云途 · 广州白云机场 T2",
              "Yuntu · Guangzhou Baiyun Airport T2",
            )}
            <br />© OpenStreetMap contributors · ODbL
            <br />
            {tr("演示请使用虚构信息。", "Use sample details in this demo.")}
          </p>
        </section>
      )}
      {gatePreview && (
        <GateChange
          trip={trip}
          stages={stages}
          index={live.stageIndex}
          spent={spent}
          mps={projected?.kind === "wheelchair" ? 0.8 : base.mps}
          carrying={projected?.kind}
          selected={gatePreview.gate}
          eta={eta}
          close={cancelGate}
          save={(gate, next) => {
            applyRoute(next, gatePreview.holding);
            setTrip({ ...trip, gate });
            previewGate(undefined);
            say([
              ...messages,
              {
                by: "guide",
                text: tr("路线已更新至 ", "Route updated to ") + gate,
              },
            ]);
            navigate(1);
            notify(tr("新登机口", "New gate") + " · " + gate);
          }}
        />
      )}
      {webSettings}
      {search && (
        <FacilitySearch
          floor={floor}
          points={model.points}
          equipment={equipment}
          select={openPoint}
          close={() => find(false)}
        />
      )}
      {note && (
        <aside role="status" className="toast">
          {note}
        </aside>
      )}
    </main>
  );
}
createRoot(document.getElementById("app")!).render(<App />);
