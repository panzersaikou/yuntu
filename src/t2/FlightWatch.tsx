import { useEffect, useRef, useState } from "react";
import { BellRing, Navigation, Plane, Sparkles, X } from "lucide-react";
import { gateFloor, gates } from "../indoor/plan";
import { tr } from "../language";
import { time } from "./trip";
import "./flight-watch.css";

export type FlightEvent =
  | { kind: "gate"; gate: string }
  | { kind: "delay"; minutes: number; moveCutoff: boolean };
type Pending = { event: FlightEvent; at: number };
type Report =
  | { kind: "gate"; old: string; gate: string; at: number }
  | { kind: "delay"; minutes: number; old: number; cutoff: number; at: number };
type Watch = {
  active: boolean;
  session?: number;
  clock: number;
  eta: number;
  cutoff: number;
  buffer: number;
  gate: string;
  arrived: boolean;
  busy: boolean;
  listening: boolean;
  ask: () => void;
  apply: (event: FlightEvent) => Promise<void> | void;
};

// The ETA includes all remaining walking, queues and stops. A voluntary
// pause consumes slack even if the traveller's map position is unchanged.
export function boardingRisk({
  clock,
  cutoff,
  eta,
  arrived,
  buffer,
}: Pick<Watch, "clock" | "cutoff" | "eta" | "arrived" | "buffer">) {
  if (clock >= cutoff) return "closed";
  if (arrived) return "safe";
  if (eta >= cutoff) return "late";
  if (cutoff - eta <= Math.max(5, buffer) * 60000) return "tight";
  return "safe";
}
function advice(props: Watch) {
  const { clock, cutoff, eta, gate } = props;
  const lead = Math.floor((cutoff - eta) / 60000);
  switch (boardingRisk(props)) {
    case "closed":
      return tr(
        "已到登机截止时间，请立即联系航司确认能否登机或改签。",
        "Boarding cutoff reached. Ask airline staff about boarding or rebooking now.",
      );
    case "late":
      return tr(
        "预计 " +
          time(eta, clock) +
          " 到 " +
          gate +
          "，可能赶不上 " +
          time(cutoff, clock) +
          " 截止。请取消非必要停留并联系航司。",
        "ETA " +
          time(eta, clock) +
          " at " +
          gate +
          " may miss the " +
          time(cutoff, clock) +
          " cutoff. Skip optional stops and contact the airline.",
      );
    case "tight":
      return tr(
        "预计 " +
          time(eta, clock) +
          " 到 " +
          gate +
          "，距截止" +
          (lead ? "只余 " + lead + " 分钟" : "不足 1 分钟") +
          "。请尽快前往登机口，减少非必要停留。",
        "ETA " +
          time(eta, clock) +
          " at " +
          gate +
          " leaves " +
          (lead ? "only " + lead + " min" : "under a minute") +
          ". Prioritize boarding and skip optional stops.",
      );
    default:
      return "";
  }
}
function describeEvent(e: FlightEvent) {
  return e.kind === "gate"
    ? tr("换口至 ", "Gate change to ") + e.gate
    : tr(
        "航班延误 " + e.minutes + " 分钟",
        "Flight delayed " + e.minutes + " min",
      ) +
        (e.moveCutoff
          ? tr("，截止同步顺延", " · Cutoff moves too")
          : tr("，截止不变", " · Cutoff unchanged"));
}
function describeReport(r: Report) {
  if (r.kind === "gate")
    return (
      tr("登机口变更", "Gate changed") +
      " · " +
      r.old +
      " → " +
      r.gate +
      " (" +
      gateFloor(r.gate) +
      ") · " +
      tr("已更新路线", "Route updated")
    );
  return (
    tr(
      "航班延误 " + r.minutes + " 分钟",
      "Flight delayed " + r.minutes + " min",
    ) +
    " · " +
    (r.cutoff !== r.old
      ? tr("登机截止 ", "Cutoff ") +
        time(r.old, r.at) +
        " → " +
        time(r.cutoff, r.at)
      : tr(
          "仍按 " + time(r.old, r.at) + " 截止，请核对航显",
          "Keep the " + time(r.old, r.at) + " cutoff. Check airport displays.",
        ))
  );
}
function EventDialog({
  watch,
  pending,
  cancel,
  close,
  schedule,
}: {
  watch: Watch;
  pending?: Pending;
  cancel: () => void;
  close: () => void;
  schedule: (p: Pending) => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [kind, choose] = useState<"delay" | "gate">("gate");
  const [target, select] = useState("");
  const [minutes, postpone] = useState(30);
  const [move, extend] = useState(false);
  const [after, setAfter] = useState(0);
  useEffect(() => {
    const el = modal.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const { clock, cutoff, gate, arrived, busy } = watch;
  const at = clock + (arrived ? 0 : after) * 60000;
  const gateEvent = kind === "gate";
  const event: FlightEvent = gateEvent
    ? { kind, gate: target }
    : { kind, minutes, moveCutoff: move };
  return (
    <dialog
      className="yuntu-event"
      ref={modal}
      onCancel={close}
      aria-labelledby="yuntu-event-title"
    >
      <div className="yw-row">
        <h2 id="yuntu-event-title">
          <Plane size={19} />
          {tr("模拟航班动态", "Simulate a flight update")}
        </h2>
        <button type="button" onClick={close} aria-label={tr("关闭", "Close")}>
          <X size={18} />
        </button>
      </div>
      <p>
        {gate} · {tr("登机截止 ", "Boarding cutoff ")}
        {time(cutoff, clock)} · {tr("模拟时间 ", "Live clock ")}
        {time(clock)}
      </p>
      {pending ? (
        <>
          <strong>
            {time(pending.at, clock)} · {describeEvent(pending.event)}
          </strong>
          <p>
            {tr(
              "按 Live 时钟触发。暂停时间会同时暂停倒计时。",
              "Follows the Live clock, including pauses.",
            )}
          </p>
          <button className="yw-submit" disabled={busy} onClick={cancel}>
            {tr("取消待触发的航变", "Cancel scheduled update")}
          </button>
        </>
      ) : (
        <>
          <div className="yw-switch">
            <button
              type="button"
              aria-pressed={gateEvent}
              onClick={() => choose("gate")}
            >
              {tr("更换登机口", "Gate change")}
            </button>
            <button
              type="button"
              aria-pressed={!gateEvent}
              onClick={() => choose("delay")}
            >
              {tr("航班延误", "Flight delay")}
            </button>
          </div>
          {gateEvent ? (
            <label>
              {tr("新登机口", "New gate")}
              <select value={target} onChange={(e) => select(e.target.value)}>
                <option value="">
                  {tr(
                    "选择同一出发区的登机口",
                    "Choose a gate in the same zone",
                  )}
                </option>
                {gates
                  .filter((g) => g.ref[0] === gate[0] && g.ref !== gate)
                  .map((g) => (
                    <option key={g.ref} value={g.ref}>
                      {g.ref} · {g.floor}
                    </option>
                  ))}
              </select>
            </label>
          ) : (
            <>
              <label>
                {tr("起飞延误", "Departure delayed by")}
                <select
                  value={minutes}
                  onChange={(e) => postpone(+e.target.value)}
                >
                  {[15, 30, 45, 60, 90, 120, 180].map((n) => (
                    <option key={n} value={n}>
                      {n} {tr("分钟", "min")}
                    </option>
                  ))}
                </select>
              </label>
              <label className="yw-check">
                <input
                  type="checkbox"
                  checked={move}
                  onChange={(e) => extend(e.target.checked)}
                />
                {tr(
                  "模拟航司已确认登机截止同步顺延至 ",
                  "Also simulate airline confirmation of a new boarding cutoff at ",
                ) + time(cutoff + minutes * 60000, clock)}
              </label>
            </>
          )}
          {!arrived && (
            <label>
              {tr("收到通知的时间", "When to notify")}
              <select value={after} onChange={(e) => setAfter(+e.target.value)}>
                <option value={0}>{tr("立即", "Now")}</option>
                {[1, 5, 10].map((n) => (
                  <option key={n} value={n}>
                    {tr("模拟 " + n + " 分钟后", n + " Live min from now")}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p>
            {tr(
              "仅用于演示，未连接机场航显。换口时自动更新剩余路线。",
              "Demo only. No live airport feed. Gate changes reroute the remaining trip.",
            )}
          </p>
          <button
            type="button"
            className="yw-submit"
            disabled={busy || (gateEvent && (!target || target === gate))}
            onClick={() => schedule({ event, at })}
          >
            {at === clock
              ? tr("立即模拟", "Simulate now")
              : tr("定时触发", "Schedule update") + " · " + time(at, clock)}
          </button>
        </>
      )}
    </dialog>
  );
}

// One clock-driven event at a time. The device does not need an LLM or a
// network request on every frame. The route owner applies the actual update.
export function useFlightWatch(watch: Watch) {
  const { active, session, gate, clock, cutoff, busy, arrived } = watch;
  const [open, show] = useState(false);
  const [pending, queue] = useState<Pending>();
  const [report, publish] = useState<Report>();
  const [error, fail] = useState("");
  // Dismissing a message silences only this update and severity. A recovered
  // margin rearms warnings without replaying an old gate announcement.
  const [seenReport, readReport] = useState<Report>();
  const [muted, mute] = useState(false);
  const generation = useRef(0);
  const previous = useRef({ gate, cutoff });
  const submitted = useRef<Pending>();
  const risk = boardingRisk(watch);
  useEffect(() => {
    previous.current = { gate, cutoff };
    submitted.current = undefined;
    queue(undefined);
    publish(undefined);
    fail("");
    readReport(undefined);
    mute(false);
    show(false);
    return () => {
      generation.current++;
    };
  }, [active, session]);
  useEffect(() => {
    if (!active) return;
    const old = previous.current;
    previous.current = { gate, cutoff };
    if (old.gate !== gate)
      publish({ kind: "gate", at: clock, gate, old: old.gate });
    else if (old.cutoff !== cutoff)
      publish({
        kind: "delay",
        at: clock,
        old: old.cutoff,
        cutoff,
        minutes: Math.round((cutoff - old.cutoff) / 60000),
      });
  }, [gate, cutoff, active]);
  useEffect(() => mute(false), [risk, report, error]);
  function dismiss() {
    readReport(report);
    mute(true);
    fail("");
  }
  useEffect(() => {
    if (watch.listening && !error) {
      readReport(report);
      mute(true);
    }
  }, [watch.listening, report, risk, error]);
  useEffect(() => {
    if (!active || !pending || busy || submitted.current === pending) return;
    if (clock < pending.at) {
      if (arrived) {
        queue(undefined);
        show(false);
        fail(
          tr(
            "已提前到达，定时航变已取消。可在登机口立即模拟。",
            "Arrived before the scheduled update. You can simulate it now at the gate.",
          ),
        );
      }
      return;
    }
    submitted.current = pending;
    const { event } = pending;
    const current = generation.current;
    queue(undefined);
    show(false);
    fail("");
    if (event.kind === "delay" && !event.moveCutoff) {
      publish({
        kind: "delay",
        at: clock,
        old: cutoff,
        cutoff,
        minutes: event.minutes,
      });
      return;
    }
    if (event.kind === "gate" && gate === event.gate) return;
    const onError = (e: unknown) => {
      if (current !== generation.current) return;
      fail(
        tr(
          "模拟航变未能应用，请核对当前行程并重试。",
          "Could not apply the simulated update. Review the trip and retry.",
        ) +
          (e instanceof Error &&
          !(e instanceof TypeError) &&
          !(document.documentElement.lang === "en" && /[一-龥]/.test(e.message))
            ? " " + e.message
            : ""),
      );
    };
    try {
      Promise.resolve(watch.apply(event)).catch(onError);
    } catch (e) {
      onError(e);
    }
  }, [active, pending, clock, busy, arrived]);
  const message = active ? advice(watch) : "";
  const update = active && report ? describeReport(report) : "";
  const unread = report !== seenReport ? update : "";
  const showNotice = active && !muted && (message || unread || error);
  const openEvents = () => show(true);
  const button = active && (
    <button
      className="yw-events"
      type="button"
      onClick={openEvents}
      aria-label={tr("模拟航班动态", "Simulate flight updates")}
    >
      <BellRing size={15} />
      {pending ? time(pending.at, clock) : tr("模拟航变", "Flight demo")}
    </button>
  );
  const summary =
    active && (message || update || error) ? (
      <div className="yw-summary" role="status">
        {update && (
          <div>
            {tr("模拟", "Demo")} · {update}
          </div>
        )}
        {error && <div>{error}</div>}
        {message && <strong>{message}</strong>}
      </div>
    ) : null;
  const overlay = active && (
    <>
      {open && (
        <EventDialog
          watch={watch}
          pending={pending}
          close={() => show(false)}
          cancel={() => {
            queue(undefined);
            show(false);
          }}
          schedule={(p) => {
            queue(p);
            show(false);
          }}
        />
      )}
      {!!showNotice && !watch.listening && !open && (
        <aside className="yw-alert" data-risk={message ? "true" : "false"}>
          <button
            type="button"
            className="yw-details"
            onClick={() => {
              dismiss();
              watch.ask();
            }}
          >
            <span>
              <Sparkles size={15} />
              {tr("行程助手 · 模拟提醒", "Trip assistant · Demo")}{" "}
              <Navigation size={13} />
            </span>
            <span role="alert">
              {error || unread}
              {message && <strong>{message}</strong>}
            </span>
          </button>
          <button
            type="button"
            onClick={dismiss}
            aria-label={tr("收起提醒", "Dismiss alert")}
          >
            <X size={16} />
          </button>
        </aside>
      )}
    </>
  );
  return { button, summary, overlay, openEvents };
}
