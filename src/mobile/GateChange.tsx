import { useEffect, useMemo, useRef, useState } from "react";
import { gates, type Kind } from "../indoor/plan";
import { tr } from "../language";
import { china, time, type Timed } from "../t2/trip";
import { changeGate, end, type Trip } from "./journey";

type Props = {
  trip: Trip;
  stages: Timed[];
  index: number;
  spent: number;
  mps: number;
  carrying?: Kind;
  selected: string;
  eta: number;
  close: () => void;
  save: (gate: string, route: Timed[]) => void;
};
export function GateChange({
  trip,
  stages,
  index,
  spent,
  mps,
  carrying,
  selected,
  eta,
  close,
  save,
}: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = modal.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const [gate, select] = useState(selected);
  const next = useMemo(
    () => changeGate(trip, gate, stages, index, spent, mps, carrying),
    [trip, gate, stages, index, spent, mps, carrying],
  );
  const arrival = next ? eta + (end(next) - end(stages)) * 1000 : eta;
  const margin = china(trip.cutoff) - arrival;
  const format = (n: number) =>
    time(n, china(trip.leave)).replace("次日", tr("次日", "Next day"));
  return (
    <dialog
      className="pair gate-change"
      ref={modal}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="line">
        <h2>{tr("更换登机口", "Change gate")}</h2>
        <button className="ghost" onClick={close}>
          {tr("取消", "Cancel")}
        </button>
      </div>
      <p>
        {tr(
          "选择同一出发区域内的新登机口。已走过的路和办理进度保持不变。",
          "Choose another gate in the same departure area. Your progress and completed checks are kept.",
        )}
      </p>
      <label>
        {tr("当前登机口", "Current gate")} · {trip.gate}
        <select value={gate} onChange={(e) => select(e.target.value)}>
          <option value="">{tr("选择新登机口", "Select a new gate")}</option>
          {gates
            .filter((g) => g.ref[0] === trip.gate[0] && g.ref !== trip.gate)
            .map((g) => (
              <option key={g.ref} value={g.ref}>
                {g.ref} · {g.floor}
              </option>
            ))}
        </select>
      </label>
      {next && (
        <>
          <div className="line">
            <b>{tr("预计到达", "Gate ETA")}</b>
            <strong>
              {format(eta)} → {format(arrival)}
            </strong>
          </div>
          <p className={margin < trip.buffer * 60000 ? "warning" : ""}>
            {margin <= 0
              ? tr(
                  "预计赶不上登机，请联系航司确认。",
                  "You may miss boarding. Check with your airline.",
                )
              : tr(
                  "距登机截止还有 " + Math.floor(margin / 60000) + " 分钟。",
                  Math.floor(margin / 60000) + " min before boarding closes.",
                )}
          </p>
        </>
      )}
      <button
        className="primary"
        disabled={!next}
        onClick={() => next && save(gate, next)}
      >
        {tr("确认换口", "Confirm change")}
      </button>
    </dialog>
  );
}
