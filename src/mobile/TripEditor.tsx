import { useMemo, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Check,
  ChevronLeft,
  CircleCheck,
  Clock3,
  Footprints,
  PlaneTakeoff,
  ScanLine,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { gates, type Kind } from "../indoor/plan";
import { landmarks } from "../t2/accessDemo";
import { china, time } from "../t2/trip";
import { tr, label } from "../language";
import {
  end,
  journey,
  modes,
  points,
  scheduledStop,
  speed,
  type Stop,
  type Trip,
} from "./journey";
import { readWishes } from "./intent";
import type { WebService } from "./bridge";
import { serviceStatus } from "./Connect";
import { TicketPhoto } from "./TicketPhoto";

type Props = {
  trip: Trip;
  stops: Stop[];
  toggle: ReactNode;
  initial: boolean;
  paired?: boolean;
  service?: WebService;
  carrying?: Kind;
  close: () => void;
  apply: (trip: Trip, stops: Stop[]) => void;
};
const mins = (s: number) => Math.ceil(s / 60) + tr(" 分钟", " min");

function prepare(draft: Trip, previous: Stop[], text: string, carrying?: Kind) {
  const { changes, visits } = readWishes(text);
  const trip = { ...draft, ...changes };
  const stops = [...previous];
  const missing: Kind[] = [];
  for (const { kind, minutes, afterSecurity } of visits) {
    const stop = scheduledStop(kind, trip, minutes, afterSecurity);
    if (!stop) {
      missing.push(kind);
      continue;
    }
    const i = stops.findIndex((s) => points.get(s.id)?.kind === kind);
    if (i === -1) stops.push(stop);
    else stops[i] = stop;
  }
  const result = journey(trip, stops, carrying);
  const planned: Stop[] = [];
  for (const s of result.stages) {
    const stop = stops.find((v) => v.id === s.stop_id);
    if (stop) planned.push(stop);
  }
  const arrival = result.start + end(result.stages) * 1000;
  const buffer = result.cutoff - arrival;
  const baseline = journey(trip, [], carrying);
  return {
    trip,
    stops: planned,
    arrival,
    buffer,
    missing,
    direct: baseline.start + end(baseline.stages) * 1000,
    unrecognized:
      !!text.trim() && visits.length === 0 && !Object.keys(changes).length,
    medical: visits.some((s) => s.kind === "pharmacy"),
    changed: Object.keys(changes).length > 0,
  };
}
export function TripEditor({
  trip,
  stops,
  toggle,
  initial,
  paired = false,
  service,
  carrying,
  close,
  apply,
}: Props) {
  const [page, go] = useState(initial ? 0 : 1);
  const [draft, set] = useState(trip);
  const [text, write] = useState("");
  const [scanning, lock] = useState(false);
  const [estimated, estimate] = useState(false);
  const [fromTicket, setFromTicket] = useState(false);

  const patch = (part: Partial<Trip>) => set({ ...draft, ...part });
  const valid = Boolean(
    draft.gate &&
      draft.leave &&
      draft.cutoff &&
      china(draft.cutoff) > china(draft.leave),
  );
  const preview = useMemo(
    () =>
      valid && page === 2
        ? prepare(
            draft,
            draft.gate === trip.gate && draft.travel === trip.travel
              ? stops
              : [],
            text,
            carrying,
          )
        : null,
    [draft, text, valid, page, stops, carrying, trip],
  );
  const labels = [
    tr("个人偏好", "Preferences"),
    tr("行程", "Trip"),
    tr("行程助手", "Assistant"),
  ];
  const pace = (t: Trip) =>
    (carrying === "wheelchair" ? 0.8 : speed(t)).toFixed(2) + " m/s";
  const format = (n: number) =>
    time(n, china(draft.leave)).replace("次日", tr("次日", "Next day"));
  const review = preview?.trip;
  return (
    <section className="scroll edit setup" key={page}>
      <header>
        {page > 0 ? (
          <button className="ghost" onClick={() => go(page - 1)}>
            <ChevronLeft />
            {tr("上一步", "Back")}
          </button>
        ) : (
          <h1>
            <i>
              <PlaneTakeoff />
            </i>
            {tr("云途", "Yuntu")}
          </h1>
        )}
        <div className="headtools">
          {toggle}
          <button className="ghost" onClick={close}>
            {initial ? tr("使用示例", "Use demo") : tr("取消", "Cancel")}
          </button>
        </div>
      </header>
      <nav aria-label={tr("行程设置", "Trip setup")}>
        {labels.map((title, i) => (
          <button
            key={i}
            aria-current={page === i ? "step" : undefined}
            data-done={i < page}
            disabled={i > page}
            onClick={() => go(i)}
          >
            {i < page ? <Check /> : i + 1} {title}
          </button>
        ))}
      </nav>
      {page === 0 && (
        <>
          <button className="prompt scan-entry" onClick={() => go(1)}>
            <ScanLine />
            {tr("识别机票或登机牌", "Scan a ticket or boarding pass")}
            <ArrowRight />
          </button>
          <h2>{tr("怎样走更适合你？", "How do you like to travel?")}</h2>
          <p className="hint">
            {tr(
              "按同行者中走得最慢的人填写。以下信息选填，只在本机用于本次行程。",
              "Use the pace of your slowest companion. These details are optional and stay on this phone for this trip.",
            )}
          </p>
          <div className="sheet rows">
            <label>
              {tr("年龄段", "Age group")}
              <select
                value={draft.age}
                onChange={(e) => patch({ age: e.target.value as Trip["age"] })}
              >
                <option value="">{tr("不填写", "Prefer not to say")}</option>
                <option value="child">{tr("未满 16 岁", "Under 16")}</option>
                <option value="young">16–24</option>
                <option value="adult">25–59</option>
                <option value="senior">60+</option>
              </select>
            </label>
            <label>
              {tr("第一次来白云 T2", "First visit to Baiyun T2")}
              <input
                type="checkbox"
                checked={draft.firstVisit}
                onChange={(e) =>
                  patch({
                    firstVisit: e.target.checked,
                    buffer: e.target.checked
                      ? Math.max(15, draft.buffer)
                      : draft.buffer,
                  })
                }
              />
            </label>
            <label>
              {tr("需要慢一点走", "I prefer a slower pace")}
              <input
                type="checkbox"
                checked={draft.relaxed}
                onChange={(e) => patch({ relaxed: e.target.checked })}
              />
            </label>
            <label>
              {tr("无台阶路线，优先直梯", "Step-free route with lifts")}
              <input
                type="checkbox"
                disabled={draft.chair || !!carrying}
                checked={draft.chair || draft.stepFree || !!carrying}
                onChange={(e) => patch({ stepFree: e.target.checked })}
              />
            </label>
            <label>
              {tr("需要轮椅协助", "I need wheelchair assistance")}
              <input
                type="checkbox"
                checked={draft.chair}
                onChange={(e) => patch({ chair: e.target.checked })}
              />
            </label>
          </div>
          <div className="setup-estimate">
            <Footprints />
            <div>
              <b>
                {tr("估算步速", "Estimated pace")} · {pace(draft)}
              </b>
              <p>
                {tr(
                  "根据年龄段和通行偏好估算，无需手动输入。",
                  "Estimated from your age group and mobility preferences.",
                )}
              </p>
            </div>
          </div>
          {draft.firstVisit && (
            <p className="hint">
              {tr(
                "已为初次来访多留时间，下一步可调整。",
                "We recommend extra time for a first visit. Adjust it on the next step.",
              )}
            </p>
          )}
          {draft.chair && (
            <p className="warning">
              {tr(
                "将使用直梯和适用的协助柜台。实际轮椅服务请向航司预约。",
                "We’ll use lifts and accessible desks where available. Arrange wheelchair service separately with your airline.",
              )}
            </p>
          )}
        </>
      )}
      {page === 1 && (
        <>
          <h2>{tr("确认这次航班", "Your flight and journey")}</h2>
          <p className="hint">
            {fromTicket
              ? tr(
                  "已填入核对的票面信息。请检查下方各项。",
                  "Ticket details added. Check the fields below.",
                )
              : tr(
                  "可使用示例航班，或按航司通知手动填写。",
                  "Use the sample flight or enter your airline’s details below.",
                )}
          </p>
          <TicketPhoto
            paired={paired}
            provider={service?.scanProvider}
            draft={draft}
            lock={lock}
            apply={(values, isEstimate) => {
              patch(values);
              estimate(isEstimate);
              setFromTicket(true);
            }}
          />
          {service && !service.scan && (
            <div className="scan-status" role="status">
              {service.chat
                ? tr(
                    "本场未开启机票识别。",
                    "Ticket scan is unavailable for this session.",
                  )
                : serviceStatus(service)}
              {tr(
                " 可先选图预览或手动填写。",
                " Preview an image or enter details below.",
              )}
              {!service.checking && (
                <button onClick={() => service.retry()}>
                  {tr("重新连接", "Reconnect")}
                </button>
              )}
            </div>
          )}
          <div className="eyebrow">
            {tr("白云机场 T2 · 北京时间", "Baiyun T2 · China time")}
          </div>
          <div className="sheet rows">
            <label>
              {tr("航班号", "Flight")}
              <input
                value={draft.flight}
                maxLength={10}
                placeholder={tr("选填", "Optional")}
                onChange={(e) =>
                  patch({ flight: e.target.value.toUpperCase() })
                }
              />
            </label>
            <label>
              {tr("登机口", "Gate")}
              <select
                value={draft.gate}
                onChange={(e) => patch({ gate: e.target.value })}
              >
                {!draft.gate && (
                  <option value="" disabled>
                    {tr("请选登机口", "Select a gate")}
                  </option>
                )}
                {gates.map((g) => (
                  <option value={g.ref} key={g.ref}>
                    {g.ref} · {g.floor}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {tr("出发地点", "From")}
              <select
                value={draft.from}
                onChange={(e) =>
                  patch({
                    from: +e.target.value,
                    travel: draft.travel === "walking" ? "taxi" : draft.travel,
                  })
                }
              >
                {landmarks.map((p, i) => (
                  <option value={i} key={p.place.id}>
                    {label(p.place.name)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {tr("交通方式", "Travel by")}
              <select
                value={draft.travel}
                onChange={(e) =>
                  patch({ travel: e.target.value as Trip["travel"] })
                }
              >
                {(Object.keys(modes) as Trip["travel"][])
                  .filter(
                    (m) => m !== "walking" || landmarks[draft.from].nearby,
                  )
                  .map((m) => (
                    <option key={m} value={m}>
                      {label(modes[m])}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              {tr("出发时间", "Leave at")}
              <input
                type="datetime-local"
                value={draft.leave}
                onChange={(e) => patch({ leave: e.target.value })}
              />
            </label>
            <label>
              {estimated
                ? tr("登机截止（估）", "Est. cutoff")
                : tr("登机截止", "Gate closes")}
              <input
                type="datetime-local"
                value={draft.cutoff}
                onChange={(e) => {
                  patch({ cutoff: e.target.value });
                  estimate(false);
                }}
              />
            </label>
            <label>
              {tr("预留时间", "Buffer")}
              <select
                value={draft.buffer}
                onChange={(e) => patch({ buffer: +e.target.value })}
              >
                {[5, 10, 15, 20, 30, 45].map((n) => (
                  <option key={n} value={n}>
                    {mins(n * 60)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {tr("已在线值机", "Checked in online")}
              <input
                type="checkbox"
                checked={draft.online}
                onChange={(e) => patch({ online: e.target.checked })}
              />
            </label>
            <label>
              {tr("有行李托运", "Bags to check")}
              <input
                type="checkbox"
                checked={draft.bag}
                onChange={(e) => patch({ bag: e.target.checked })}
              />
            </label>
          </div>
          {!valid && (
            <p className="warning">
              {!draft.gate || !draft.cutoff
                ? tr(
                    "请选择登机口并填写登机截止时间。",
                    "Select your gate and enter the boarding cutoff.",
                  )
                : tr(
                    "登机截止应晚于出发时间。",
                    "Boarding must close after departure from your starting point.",
                  )}
            </p>
          )}
        </>
      )}
      {page === 2 && (
        <>
          <h2>{tr("还有什么想安排的？", "What else would you like to do?")}</h2>
          <p className="hint">
            {tr(
              "把想法告诉本机助手。你可以说想在哪一段停留、停多久，也可以留空。",
              "Tell the on-device assistant where to stop and for how long. Leave this blank to go straight to your gate.",
            )}
          </p>
          <div className="sheet setup-request">
            <label htmlFor="wishes">
              <Sparkles />
              {tr("告诉云途", "Ask Yuntu")}
            </label>
            <textarea
              id="wishes"
              rows={3}
              maxLength={320}
              value={text}
              placeholder={tr(
                "例如，坐地铁到机场，安检后喝杯咖啡 10 分钟，再逛免税店。",
                "Take the metro. After security, stop for coffee for 10 min and visit duty free.",
              )}
              onChange={(e) => write(e.target.value)}
            />
            <small>
              <ShieldCheck />
              {tr(
                "这句话不上传，仅保留确认后的安排。",
                "Your message stays on this phone. Only the confirmed plan is kept.",
              )}
            </small>
          </div>
          {preview && review && (
            <div className="sheet setup-review" aria-live="polite">
              <div className="line">
                <b>
                  <Clock3 /> {tr("预计到达", "Gate ETA")} · {review.gate}
                </b>
                <strong>{format(preview.arrival)}</strong>
              </div>
              <p>
                {label(landmarks[review.from].place.name)} ·{" "}
                {label(modes[review.travel])} ·{" "}
                {estimated
                  ? tr("登机截止（估）", "Est. cutoff")
                  : tr("登机截止", "Gate closes")}{" "}
                {format(china(review.cutoff))}
              </p>
              {preview.changed && (
                <p>
                  {pace(review)} ·{" "}
                  {review.online
                    ? tr("已值机", "Checked in")
                    : tr("未值机", "Check-in needed")}{" "}
                  ·{" "}
                  {review.bag
                    ? tr("有托运", "Bag drop")
                    : tr("无托运", "No bag drop")}{" "}
                  {(review.chair || review.stepFree || carrying) &&
                    tr("· 无台阶", "· Step-free")}
                </p>
              )}
              {preview.stops.map((s) => {
                const p = points.get(s.id)!;
                return (
                  <div key={s.id} className="setup-stop">
                    <CircleCheck />
                    {p.f} · {label(p.name)}
                    <b>{mins(s.minutes * 60)}</b>
                  </div>
                );
              })}
              {preview.medical && (
                <div className="warning">
                  {tr(
                    "如需紧急协助，请立即拨打 120 或向工作人员求助。不要等待导航。",
                    "If you need urgent help, call 120 in China or ask staff immediately. Do not wait for directions.",
                  )}
                </div>
              )}
              {preview.missing.includes("duty") && (
                <div className="warning">
                  {tr(
                    "免税区仅限国际出发安检后进入，未加入此次行程。",
                    "Duty free is only available after international security. This stop was left out.",
                  )}
                </div>
              )}
              {preview.missing.some((s) => s !== "duty") && (
                <div className="warning">
                  {tr(
                    "部分设施不在这段路线的可达范围内，仅加入上方停留。",
                    "Some requested stops are unavailable on this route. Only those shown were added.",
                  )}
                </div>
              )}
              {preview.unrecognized && (
                <div className="warning">
                  {tr(
                    "这句话暂时没有识别出可添加的停留。可以换个说法。",
                    "I couldn’t match a stop. Try rephrasing your request.",
                  )}
                </div>
              )}
              {preview.buffer < review.buffer * 60000 && (
                <div className="warning">
                  {preview.buffer <= 0
                    ? tr(
                        "预计赶不上登机，请提前出发或联系航司。",
                        "You may miss boarding. Leave earlier or contact your airline.",
                      )
                    : tr(
                        "剩余时间低于预留时间。",
                        "This leaves less than your requested buffer.",
                      )}{" "}
                  {preview.stops.length > 0 &&
                    !preview.medical &&
                    tr(
                      "取消停留可在 " + format(preview.direct) + " 到达。",
                      "Going straight to your gate gives an ETA of " +
                        format(preview.direct) +
                        ".",
                    )}
                </div>
              )}
            </div>
          )}
        </>
      )}
      <button
        className="primary"
        disabled={page === 1 && (!valid || scanning)}
        onClick={() =>
          page < 2
            ? go(page + 1)
            : preview && apply(preview.trip, preview.stops)
        }
      >
        {page === 2 ? tr("确认行程", "Confirm trip") : tr("下一步", "Continue")}{" "}
        <ArrowRight />
      </button>
      {page === 0 && (
        <button
          className="row-button"
          onClick={() => {
            set(trip);
            setFromTicket(false);
            estimate(false);
            go(1);
          }}
        >
          {tr("暂时跳过", "Skip preferences")}
        </button>
      )}
    </section>
  );
}
