import "../src/mobile/bridge";
try {
  if (localStorage.getItem("yuntu-trial-lang") === "zh")
    document.documentElement.lang = "zh-CN";
} catch {}

(() => {
  const $ = (s) => document.querySelector(s),
    nav = $("#tabs"),
    msg = $("#localbar span"),
    help = $("#installHelp"),
    link = $("#save");
  const paths = [
    "M4 4h5l3 6 7-3a2 2 0 0 1 2 4L7 17l-5-5 3-1 2 1 2-1z M4 21h16",
    "M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15 M15 6v15",
    "M10 4l2 7 7 2-7 2-2 7-2-7-7-2 7-2z M19 2v6 M16 5h6",
    "M17 8a5 5 0 1 1-10 0 5 5 0 0 1 10 0z M3 21c0-8 18-8 18 0",
  ];
  let tab = 0,
    state = 0,
    local = false;
  $("#connection").onclick = () =>
    window.dispatchEvent(new Event("yuntu-settings"));
  const zh = () => document.documentElement.lang !== "en";
  const t = (a, b) => (zh() ? b : a);
  const labels = () =>
    zh()
      ? ["行程", "地图", "助手", "我的"]
      : ["Trip", "Map", "Assistant", "Profile"];
  const buttons = paths.map((d, i) => {
    const b = document.createElement("button");
    b.innerHTML =
      '<svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" aria-hidden="true" width="22" height="22"><path d="' +
      d +
      '"/></svg><span></span>';
    b.onclick = () => window.yuntuTab?.(i);
    nav.append(b);
    return b;
  });
  function refresh() {
    buttons.forEach((b, i) => {
      b.lastChild.textContent = labels()[i];
      b.setAttribute("aria-current", String(tab === i));
    });
    msg.textContent = window.yuntuService.checking
      ? t("Connecting…", "正在连接…")
      : t("On device · Connect", "本机服务 · 连接");
    if (window.yuntuService.chat) {
      msg.textContent = local
        ? t("Local guide", "本机助手")
        : t("Online AI", "在线 AI") +
          " · " +
          (window.yuntuService.selected?.label ?? window.yuntuService.provider);
    }
    msg.classList.toggle("ok", window.yuntuService.chat && !local);
    link.textContent = [
      t("Saving…", "保存中…"),
      t("Ready offline", "已可离线使用"),
      t("Install help", "安装帮助"),
    ][state];
  }
  link.onclick = () => {
    help.querySelector("h2").textContent = t(
      "Keep Yuntu on this phone",
      "把云途放到桌面",
    );
    const [p, q] = help.querySelectorAll("p");
    p.textContent = t(
      "On iPhone, open in Safari and tap Share → Add to Home Screen. On Android, open the Chrome menu and tap Add to Home screen.",
      "iPhone 用 Safari 打开，点分享 → 添加到主屏幕。安卓用 Chrome 打开，点菜单 → 添加到主屏幕。",
    );
    q.textContent = t(
      "Open the new icon while online. Wait for “Ready offline” before disconnecting. The trip resets on reload.",
      "第一次从桌面打开时请保持联网，看到“已可离线使用”后再断网。刷新页面会重置演示行程。",
    );
    help.querySelector("a").textContent = t("Show the QR code", "显示二维码");
    help.showModal();
  };
  help.querySelector("button").onclick = () => help.close();
  window.addEventListener("yuntu-ui", ({ detail: { action, value } }) => {
    if (action === "setup") nav.hidden = value !== "done";
    if (action === "assistant") local = value === "local";
    if (action === "tab") tab = Number(value);
    if (action === "language") {
      try {
        localStorage.setItem("yuntu-trial-lang", value);
      } catch {}
    }
    if (action === "share") {
      if (navigator.share) navigator.share({ text: value }).catch(() => {});
      else window.prompt(t("Copy trip", "复制行程"), value);
    }

    refresh();
  });
  addEventListener("yuntu-service", refresh);
  refresh();
  (async () => {
    try {
      const sw = navigator.serviceWorker;
      if (!sw || !window.caches) throw Error();
      await sw.register("./worker.js", { scope: "./", updateViaCache: "none" });
      await sw.ready;
      if (!sw.controller)
        await new Promise((resolve, reject) => {
          sw.addEventListener("controllerchange", resolve, { once: true });
          setTimeout(reject, 15000);
        });
      const channel = new MessageChannel();
      let timer;
      const data = await new Promise((resolve, reject) => {
        timer = setTimeout(reject, 8000);
        channel.port1.onmessage = (e) => resolve(e.data);
        sw.controller.postMessage("check", [channel.port2]);
      });
      clearTimeout(timer);
      state = data === true ? 1 : 2;
    } catch {
      state = 2;
    }
    refresh();
  })();
})();
