// The installed PWA and the normal browser use the same origin. There is no
// relay address, pairing code, credential or model configuration on the phone.
export type Model = { id: string; label: string; provider: string };
export type ReplyInfo = {
  provider: string;
  model?: string;
  tokens?: number;
  elapsedMs: number;
};
export type Result = {
  model?: string;
  info?: ReplyInfo;
  status: number;
  answer: string;
  preview?: { kind: "wc" | "cafe" | "food"; minutes: number | null };
};
export type WebService = {
  chat: boolean;
  scan: boolean;
  provider: string;
  models: Model[];
  selected?: Model;
  scanProvider: string;
  checking: boolean;
  reason?: "offline" | "disabled" | "unreachable";
  retry: () => Promise<void>;
};
type Host = Window & {
  yuntuService: WebService;
  yuntuTab?: (index: number) => void;
  yuntuBack?: () => boolean;
};
export const host = window as unknown as Host;

export function notifyShell(
  action: "assistant" | "tab" | "setup" | "share" | "ready" | "language",
  value = "",
) {
  window.dispatchEvent(
    new CustomEvent("yuntu-ui", { detail: { action, value } }),
  );
}

let revision = 0;
function publish(state: Partial<WebService>) {
  Object.assign(host.yuntuService, state);
  window.dispatchEvent(new Event("yuntu-service"));
}
let preference = "";
export function chooseModel(model: Model) {
  preference = model.id;
  publish({ provider: model.provider, selected: model });
}
function disable(reason: WebService["reason"]) {
  ++revision;
  publish({
    chat: false,
    scan: false,
    provider: "",
    selected: undefined,
    models: [],
    scanProvider: "",
    checking: false,
    reason,
  });
}
async function request(path: string, init: RequestInit, ms: number) {
  const timer = new AbortController();
  const id = setTimeout(() => timer.abort(), ms);
  try {
    const response = await fetch("/api/" + path, {
      ...init,
      signal: timer.signal,
      redirect: "error",
      credentials: "same-origin",
      cache: "no-store",
    });
    const data = response.headers
      .get("Content-Type")
      ?.includes("application/json")
      ? await response.json()
      : null;
    return { status: response.status, data };
  } finally {
    clearTimeout(id);
  }
}
async function refresh(manual = false) {
  if (!navigator.onLine && !manual) return disable("offline");
  const id = ++revision;
  if (manual) publish({ checking: true });
  try {
    const { status, data } = await request("status", {}, 6500);
    if (id !== revision) return;
    if (
      status !== 200 ||
      typeof data?.chat !== "boolean" ||
      typeof data?.scan !== "boolean"
    )
      return disable("unreachable");
    const models: Model[] = Array.isArray(data.models) ? data.models : [];
    const selected = models.find((m) => m.id === preference) ?? models[0];
    publish({
      chat: data.chat,
      models,
      selected,
      scanProvider: data.scanProvider ?? "OpenAI",
      scan: data.scan,
      provider: selected?.provider ?? data.provider ?? "OpenAI",
      checking: false,
      reason: data.chat ? undefined : "disabled",
    });
  } catch {
    if (id === revision) disable(navigator.onLine ? "unreachable" : "offline");
  }
}
host.yuntuService = {
  chat: false,
  scan: false,
  provider: "",
  models: [],
  scanProvider: "",
  checking: true,
  retry: () => refresh(true),
};
window.addEventListener("online", () => refresh(true));
window.addEventListener("offline", () => disable("offline"));
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void refresh();
});
window.setInterval(() => {
  if (!document.hidden && navigator.onLine && !host.yuntuService.checking)
    void refresh();
}, 60000);
void refresh();

export async function call(
  action: "ask" | "scan",
  value: unknown,
  displayed = action === "ask"
    ? host.yuntuService.provider
    : host.yuntuService.scanProvider,
): Promise<Result> {
  const failed = { status: 503, answer: "" };
  if (!(action === "ask" ? host.yuntuService.chat : host.yuntuService.scan))
    return failed;
  // Keep the reply tied to the request, even if the user switches models.
  const { selected, models } = host.yuntuService;
  const started = performance.now();
  try {
    const { status, data } = await request(
      action,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Yuntu-Provider": displayed,
          ...(action === "ask" && selected
            ? { "X-Yuntu-Model": selected.id }
            : {}),
        },
        body: JSON.stringify(value),
      },
      action === "scan" ? 55000 : 30000,
    );
    if (status === 503) void refresh();
    if (status !== 200) return { status, answer: "" };
    const model = models.find(
      (m) => m.id === (data?.model ?? selected?.id) && m.provider === displayed,
    )?.label;
    const info =
      action === "ask"
        ? {
            provider: displayed,
            model: data?.inference?.model,
            tokens: data?.inference?.tokens,
            elapsedMs: Math.round(performance.now() - started),
          }
        : undefined;
    const proposal = data?.preview;
    if (
      action === "ask" &&
      proposal &&
      ["wc", "cafe", "food"].includes(proposal.kind) &&
      (proposal.minutes === null ||
        (Number.isInteger(proposal.minutes) &&
          proposal.minutes >= 1 &&
          proposal.minutes <= 90))
    ) {
      return { status, model, info, answer: "", preview: proposal };
    }
    if (!data || (action === "ask" && typeof data.answer !== "string"))
      return { status: 502, answer: "" };
    return {
      status,
      model,
      info,
      answer: action === "ask" ? data.answer : JSON.stringify(data),
    };
  } catch {
    disable(navigator.onLine ? "unreachable" : "offline");
    return failed;
  }
}
