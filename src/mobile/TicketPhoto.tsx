import { useEffect, useRef, useState } from "react";
import { Check, ScanLine, X } from "lucide-react";
import { lookup } from "../indoor/plan";
import { tr } from "../language";
import { china, local } from "../t2/trip";
import { connectionError } from "./Connect";
import { call } from "./bridge";
import type { Trip } from "./journey";
import "./ticket-photo.css";

type Details = Pick<Trip, "flight" | "gate" | "leave" | "cutoff">;
type ScanResult = {
  status: "review" | "incompatible" | "ambiguous";
  fields: Record<
    | "flight_number"
    | "flight_date"
    | "origin"
    | "destination"
    | "terminal"
    | "gate"
    | "boarding_time"
    | "departure_time",
    string | null
  >;
  gate_ref: string | null;
  cutoff_at: string | null;
  cutoff_source: "printed" | "estimated" | null;
  cutoff_estimate_min: number | null;
};

// Preview and submit the very same JPEG. Canvas re-encoding drops EXIF and
// keeps the source filename, location metadata and original file off the wire.
async function jpeg(file: File) {
  if (
    file.size > 20 * 1024 * 1024 ||
    !/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type)
  )
    throw Error();
  const url = URL.createObjectURL(file);
  const canvas = document.createElement("canvas");
  try {
    const photo = new Image();
    photo.src = url;
    await photo.decode();
    const ratio = Math.min(
      1,
      2048 / Math.max(photo.naturalWidth, photo.naturalHeight),
    );
    canvas.width = Math.max(1, Math.round(photo.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(photo.naturalHeight * ratio));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error();
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);
    const prefix = "data:image/jpeg;base64,";
    for (const quality of [0.91, 0.79, 0.63, 0.48]) {
      const image = canvas.toDataURL("image/jpeg", quality);
      if (
        image.startsWith(prefix + "/9j/") &&
        ((image.length - prefix.length) * 3) / 4 <= 2 * 1024 * 1024
      )
        return image;
    }
    throw Error();
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = canvas.height = 1;
  }
}

function details(result: ScanResult, draft: Details) {
  const { fields, cutoff_at } = result;
  // The backend validates the departure date, midnight rollover and the
  // estimated cutoff. Never substitute boarding time for the deadline.
  const cutoff =
    cutoff_at &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(cutoff_at) &&
    Number.isFinite(china(cutoff_at))
      ? cutoff_at
      : "";
  const gate = lookup(result.gate_ref || "")?.ref || "";
  const flight =
    typeof fields.flight_number === "string"
      ? fields.flight_number.slice(0, 10)
      : "";
  let leave = draft.leave;
  if (
    cutoff &&
    (!leave || leave.slice(0, 10) !== cutoff.slice(0, 10) || leave >= cutoff)
  ) {
    // Shift the old lead time onto the new travel date and show it for review.
    const lead = china(draft.cutoff) - china(draft.leave);
    leave = local(
      china(cutoff) - (lead > 0 && lead < 86400000 ? lead : 180 * 60000),
    );
  }
  return { flight, gate, cutoff, leave };
}

type Props = {
  paired: boolean;
  provider?: string;
  draft: Details;
  apply: (update: Details, estimated: boolean) => void;
  lock: (busy: boolean) => void;
};

export function TicketPhoto({
  paired,
  provider = "OpenAI",
  draft,
  apply,
  lock,
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  const active = useRef(true);

  const [photo, select] = useState("");

  const [busy, wait] = useState(false);
  const [error, warn] = useState(0);
  const [result, show] = useState<ScanResult>();
  const values = result && details(result, draft);
  const estimated = result?.cutoff_source === "estimated";
  const expanded = Boolean(photo || result || busy);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;

      lock(false);
    };
  }, [lock]);
  function reset() {
    lock(false);
    warn(0);

    select("");
    show(undefined);
  }
  async function choose(file: File) {
    reset();
    wait(true);
    lock(true);
    try {
      const image = await jpeg(file);
      if (active.current) select(image);
    } catch {
      if (active.current) {
        warn(415);
        lock(false);
      }
    } finally {
      if (active.current) wait(false);
    }
  }
  async function scan() {
    if (!photo || busy || !paired) return;
    wait(true);
    warn(0);
    try {
      const response = await call(
        "scan",
        {
          consent: true,
          image: photo.split(",")[1],
        },
        provider,
      );
      if (!active.current) return;
      if (response.status !== 200) return warn(response.status);
      const data: ScanResult = JSON.parse(response.answer);
      if (data.status !== "review")
        return warn(data.status === "ambiguous" ? 409 : 400);
      if (
        !data.fields ||
        Object.values(data.fields).some(
          (v) => v !== null && typeof v !== "string",
        ) ||
        (data.gate_ref !== null && typeof data.gate_ref !== "string") ||
        (data.cutoff_at !== null && typeof data.cutoff_at !== "string")
      )
        return warn(502);
      if (!data.fields.flight_number && !data.gate_ref && !data.cutoff_at)
        return warn(422);
      show(data);
      select("");
    } catch {
      if (active.current) warn(502);
    } finally {
      if (active.current) wait(false);
    }
  }
  return (
    <section
      className="phone-scan sheet"
      aria-label={tr("机票识别", "Ticket scan")}
    >
      <input
        ref={input}
        hidden
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void choose(file);
        }}
      />
      <div className="line">
        <button
          className="phone-pick"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          <ScanLine />
          {expanded
            ? tr("重新选图", "Change image")
            : tr("识别机票或登机牌", "Scan a ticket or boarding pass")}
        </button>
        {expanded && !busy && (
          <button className="ghost" onClick={reset}>
            <X />
            {tr("取消", "Cancel")}
          </button>
        )}
      </div>
      {photo && (
        <img
          alt={tr("待发送机票预览", "Ticket preview before sending")}
          src={photo}
        />
      )}
      {busy && (
        <p role="status">
          {photo
            ? tr(
                "正在连接并识别，请稍候…",
                "Connecting and reading your ticket…",
              )
            : tr("正在准备预览…", "Preparing preview…")}
        </p>
      )}
      {photo && !busy && (
        <>
          <p>
            {tr(
              "请遮住姓名、证件号、票号和条码。确认后，这张图片将经云途服务端发给 " +
                provider +
                " 识别。",
              "Hide your name, ID, ticket number and barcode. Confirming sends this image via Yuntu to " +
                provider +
                ".",
            )}
          </p>
          <button className="primary" disabled={!paired} onClick={scan}>
            {tr("同意并发送给 " + provider, "Agree and send to " + provider)}
          </button>
        </>
      )}
      {!!error && (
        <p className="warning" role="alert">
          {error === 400
            ? tr(
                "请确认是白云 T2 出发的航班。",
                "Check that your flight departs from Baiyun T2.",
              )
            : error === 409
              ? tr(
                  "请裁剪到同一航段再选择。",
                  "Crop the image to a single flight.",
                )
              : [413, 415, 422].includes(error)
                ? tr(
                    "无法读取，请换清晰截图或手动填写。",
                    "Try a clearer screenshot or enter your details manually.",
                  )
                : error === 503
                  ? tr(
                      "主机未启用机票识别或连接超时。可手动填写。",
                      "Scan unavailable or timed out. Enter your details manually.",
                    )
                  : connectionError(error)}
        </p>
      )}
      {result && values && (
        <div aria-live="polite">
          <strong>
            {tr(
              "核对航班 · 广州白云 T2",
              "Confirm departure from Guangzhou Baiyun T2",
            )}
          </strong>
          <p>
            {[
              values.flight,
              result.fields.flight_date,
              [result.fields.origin, result.fields.destination]
                .filter(Boolean)
                .join(" → "),
              result.fields.terminal,
              result.fields.boarding_time &&
                tr("登机 ", "Boarding ") + result.fields.boarding_time,
              values.gate && tr("登机口 ", "Gate ") + values.gate,
              result.fields.departure_time &&
                tr("起飞 ", "Takeoff ") + result.fields.departure_time,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p>
            {tr("登机截止", "Gate closes")} ·{" "}
            {values.cutoff.replace("T", " ") || "—"}
          </p>
          {estimated && (
            <p className="warning">
              {tr(
                "按起飞前 " +
                  result.cutoff_estimate_min +
                  " 分钟估算，请向航司确认。",
                "Estimated " +
                  result.cutoff_estimate_min +
                  " min before takeoff. Check with your airline.",
              )}
            </p>
          )}
          {values.leave !== draft.leave && (
            <p>
              {tr("建议出发时间，可调整", "Suggested departure, editable")} ·{" "}
              {values.leave.replace("T", " ")}
            </p>
          )}
          {(!values.gate || !values.cutoff) && (
            <p className="warning">
              {tr(
                "缺失的登机口或截止时间将留空，请手填。",
                "Missing gate or cutoff fields will be cleared for manual entry.",
              )}
            </p>
          )}
          <button
            className="primary"
            onClick={() => {
              apply(values, estimated);
              reset();
            }}
          >
            <Check />
            {tr("核对后填入", "Use these details")}
          </button>
        </div>
      )}
    </section>
  );
}
