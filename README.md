# Yuntu 云途 · 广州白云机场 T2

面向手机的双语 Web App。iPhone 和 Android 扫同一张码，用浏览器直接进入。发布到 Cloudflare 后，演示者可以关掉电脑，观众无需安装 Expo Go、登录或输入连接码。

## 从 GitHub 发布

1. 打开 [Cloudflare 控制台](https://dash.cloudflare.com/)，进入 **Workers & Pages → Create application → Import a repository**，选择 GitHub。新建一个 Worker，保留之前连接模型仓库的项目。
2. 选 **panzersaikou/yuntu**。如果列表里没有它，在 GitHub 的 [应用授权](https://github.com/settings/installations) 里找到 Cloudflare，点 Configure，允许访问这个仓库，保存后刷新列表。
3. 按下表填写，点 **Deploy**。Wrangler 会自动构建网页，并创建计数器和服务端接口。

| 设置 | 填写内容 |
| --- | --- |
| Project / Worker name | `yuntuu` |
| Production branch | `main` |
| Root directory | 默认仓库根目录 |
| Build command | 留空 |
| Deploy command | `npx wrangler deploy` |

4. 第一次部署完成后，在 **yuntuu → Settings → Variables and Secrets → Add** 选择 **Secret**，名称填 `OPENAI_API_KEY`，值填自己的 OpenAI API Key。保存并点 **Deploy**。请只在 Worker 运行时的 Secret 中填写，不要写入 GitHub、前端或 Build 变量。使用 DeepSeek 官方接口时，新增同名 Secret `DEEPSEEK_API_KEY`。不填密钥也能通过 Cloudflare Workers AI 体验问答和识票。
5. 在 **Overview → Visit** 打开生产地址。在域名后加 `/share`，即可投屏或点 **Save QR** 保存二维码。二维码由浏览器生成，指向当前域名的首页。保持同一个生产域名，后续更新可以沿用这张码。

## 现场怎么演示

- **扫码**　用手机相机打开首页。右上角显示 Ready offline 后可以离线重开。iPhone 用 Safari 分享菜单、Android 用 Chrome 菜单，选择添加到主屏幕。刷新会重置演示行程。
- **设置行程**　选 Use demo 快速体验，或填写个人需求，用一句话描述想去的地方。也可以在行程设置里选 Scan a ticket or boarding pass。选图后先本地预览，确认发送后再识别，核对后才写入行程。请用模拟机票，遮住姓名、证件号和条码。
- **Preview**　拖动进度、暂停、逐站查看路线。预览独立播放，切到 Live guidance 时可从出发地或 T2 开始。
- **Live guidance**　切换 2D、2.5D 和 3D，试试暂停步行、拖动旅客、改登机口或模拟延误。行程、设施库存、时钟和航班事件均为演示数据。此版本没有接入现场定位或实时航班数据。
- **助手**　左上角切换 Online AI 和 Local guide。系统自动检查在线配置。路线、时间比较与确认改道在手机上执行。在线问答会发送问题、最多四轮对话和精简行程摘要。同一趟行程改道后保留上下文，新行程清空。可以在确认临时停留后问 “What comes after the stop I just added?”，或说 “Please plan a stop for a cappuccino.” 让模型触发手机上的路线试算。点开消息上的 Online AI 可查看本次请求的服务商、往返时间和服务商返回的模型名、token 总数（若有）。On-device 表示本机处理。若同时出现两种标签，表示模型理解需求、手机计算路线。断网时仍可用本机助手，在线问答和识票需要联网。

## 费用和隐私

点手机左上角切换在线模型或本机助手。按实际可用的密钥优先选 DeepSeek 官方 API（默认 `deepseek-flash`）或 OpenAI（默认 `gpt-4.1-mini`）。也可以用 Cloudflare 托管的 GPT-OSS 20B 或 Llama 3.3。Cloudflare 模型失败时可在同一平台尝试 Llama，消息标注实际回答的模型。机票确认页会标明图片的接收方，优先 OpenAI，未配置时使用 Cloudflare 的 Llama 4 Scout。只用脱敏示例票，核对后再应用。

公开体验默认不设每日次数和按 IP 限流，调用会消耗部署者对应平台的额度，费用及限额由平台决定。可把 `wrangler.jsonc` 中的 `CHAT_DAILY_LIMIT`、`SCAN_DAILY_LIMIT` 从 `unlimited` 改为 0 并部署以关闭对应服务，或指定每日次数。开启次数控制时仅记录每日累计次数。模型密钥只放在服务器运行时的 Secret，问答和机票不会写入应用数据库。

## 本地开发

使用 Node.js 22.19 或更新版本，在仓库根目录执行以下命令。

```sh
npm ci
npm run check
npm test
npm run dev -- --ip 127.0.0.1 --port 8876
```

打开 [本机网页](http://127.0.0.1:8876/)。本机的二维码只用于检查排版，分享时请用生产地址的 `/share`。可选的浏览器检查需要 Python Playwright 和 Chromium，在另一个终端执行 `python3 tests/phone.py`。接口测试和浏览器检查使用模拟模型响应，不消耗 API 额度。

本项目基于团队的 [RBCC 移动端和 T2 场景](https://github.com/cytochronne/RBCC/tree/feature/yuntu-final)。地图数据含 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)。繁忙情景采用 [Henry Williams 的 PHL 历史看板数据](https://huggingface.co/datasets/digitalhen/us-airport-wait-times)（© 2026，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)），经筛选、重采样及训练，仅用于模拟等待变化。渲染使用 [Three.js](public/three.LICENSE.txt)。
