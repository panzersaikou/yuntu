import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { tr } from "../language";
import { host, chooseModel } from "./bridge";
export function connectionError(status: number) {
  if (status === 429)
    return tr(
      "请求过多或已达今日体验额度。",
      "Rate or daily demo limit reached.",
    );
  if (status === 502)
    return tr(
      "模型调用失败，请检查服务端配置或稍后重试。",
      "Model request failed. Check the service configuration or try again later.",
    );
  return tr(
    "在线服务暂时不可用，可继续使用本机助手。",
    "Online service unavailable. Local guidance is still available.",
  );
}
export function serviceStatus(service: typeof host.yuntuService) {
  if (service.checking)
    return tr("正在检查在线服务…", "Checking online services…");
  if (service.reason === "offline")
    return tr(
      "手机已断网，联网后会自动重连。",
      "Offline. We’ll reconnect automatically.",
    );
  if (service.reason === "disabled")
    return tr(
      "服务端未开启在线 AI，可继续使用本机助手。",
      "Online AI is disabled on the server. Local guidance is available.",
    );
  if (!service.chat)
    return tr(
      "暂时连不上云途，请检查网络并重试。",
      "Yuntu is unreachable. Check your connection and retry.",
    );
  return (
    tr("在线服务已配置", "Online service configured") + " · " + service.provider
  );
}

export function WebConnect({
  service,
  online,
  choose,
  close,
}: {
  service: NonNullable<typeof host.yuntuService>;
  online: boolean;
  choose: (online: boolean) => void;
  close: () => void;
}) {
  const el = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    el.current?.showModal();
    return () => el.current?.close();
  }, []);
  return (
    <dialog ref={el} className="pair web-modes" onCancel={close}>
      <div className="line">
        <h2>{tr("选择助手", "Choose assistant")}</h2>
        <button aria-label={tr("关闭", "Close")} onClick={close}>
          <X />
        </button>
      </div>
      <p role="status">{serviceStatus(service)}</p>
      {service.chat && service.models.length ? (
        service.models.map((m) => (
          <button
            key={m.id}
            data-model={m.id}
            aria-pressed={online && service.selected?.id === m.id}
            onClick={() => {
              chooseModel(m);
              choose(true);
            }}
          >
            {m.label}
            <span>{m.provider}</span>
          </button>
        ))
      ) : (
        <button
          aria-pressed={online}
          disabled={!service.chat && service.checking}
          onClick={async () => {
            if (!service.chat) await service.retry();
            if (el.current && host.yuntuService.chat) choose(true);
          }}
        >
          {tr("在线 AI", "Online AI")}
          <span>
            {service.chat
              ? service.provider
              : service.checking
                ? tr("连接中…", "Connecting…")
                : tr("重新连接", "Reconnect")}
          </span>
        </button>
      )}
      <button aria-pressed={!online} onClick={() => choose(false)}>
        {tr("本机助手", "Local guide")}
        <span>{tr("离线可用", "Works offline")}</span>
      </button>
      <p>
        {tr(
          "路线和时间由手机计算。切换服务商时不转发之前的对话。Cloudflare 模型不可用时会尝试 Llama。",
          "This phone computes routes. Chat history stays with the selected provider. Cloudflare can use Llama as a backup.",
        )}
      </p>
      {service.chat && (
        <button
          className="ghost"
          disabled={service.checking}
          onClick={() => service.retry()}
        >
          {tr("重新检查连接", "Check connection")}
        </button>
      )}
    </dialog>
  );
}
