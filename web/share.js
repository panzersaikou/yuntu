import "./share.css";
import QRCode from "qrcode";
const el = (id) => document.getElementById(id);
const url = new URL("/", location.origin).href;
el("url").textContent = url;
let zh = false;
try {
  zh = localStorage.getItem("yuntu-trial-lang") === "zh";
} catch {}
function show() {
  document.documentElement.lang = zh ? "zh-CN" : "en";
  el("lang").textContent = zh ? "EN" : "中文";
  el("title").textContent = zh ? "扫码体验云途" : "Scan to try Yuntu";
  el("desc").textContent = zh
    ? "用手机相机扫码，直接进入白云机场 T2 导航演示。无需安装或登录。"
    : "Use your phone’s camera to open the demo. No app or sign-in needed.";
  el("copy").textContent = zh ? "复制链接" : "Copy link";
  el("download").textContent = zh ? "保存二维码" : "Save QR";
  el("note").textContent = zh
    ? "课堂演示 · 请使用示例机票"
    : "Classroom demo · Use a sample ticket";
}
el("lang").onclick = () => {
  zh = !zh;
  show();
};
el("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(url);
    el("copy").textContent = zh ? "已复制" : "Copied";
    setTimeout(show, 1800);
  } catch {
    window.prompt(zh ? "复制链接" : "Copy link", url);
  }
};
show();
QRCode.toCanvas(el("qr"), url, {
  width: 1080,
  margin: 4,
  errorCorrectionLevel: "M",
  color: { dark: "#081D42", light: "#FFFFFF" },
}).then(() => {
  el("qr").removeAttribute("style");
  el("download").href = el("qr").toDataURL("image/png");
});
