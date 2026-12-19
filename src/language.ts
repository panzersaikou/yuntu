// Translate at the presentation boundary. Routing IDs, search keys and the
// Live reducer's stage names remain stable when the display language changes.
export type Language = "zh" | "en";
export function english() {
  return (
    typeof document !== "undefined" && document.documentElement.lang === "en"
  );
}
export const tr = (zh: string, en: string) => (english() ? en : zh);

const labels: Record<string, string> = {
  国际出发免税集中区: "International duty free",
  广州白云: "Guangzhou Baiyun",
  白云机场: "Baiyun Airport",
  白云机场北: "Airport North",
  广州市: "Guangzhou",
  花都区: "Huadu",
  白云区: "Baiyun",
  天河区: "Tianhe",
  黄埔区: "Huangpu",
  佛山市: "Foshan",
  番禺区: "Panyu",
  海珠区: "Haizhu",
  荔湾区: "Liwan",
  越秀区: "Yuexiu",
  白云山: "Baiyun Mountain",
  帽峰山: "Maofeng Mountain",
  人和镇: "Renhe",
  嘉禾望岗: "Jiahewanggang",
  江高镇: "Jianggao",
  太和镇: "Taihe",
  钟落潭镇: "Zhongluotan",
  龙洞: "Longdong",
  石井: "Shijing",
  新华街道: "Xinhua",
  花山镇: "Huashan",
  镜湖大道: "Jinghu Ave",
  南海区: "Nanhai",
  从化区: "Conghua",
  "珠 江": "Pearl River",
  流溪河: "Liuxi River",
  新街河: "Xinjie River",
  机场大道: "Airport Ave",
  沙河: "Shahe",
  体育西路: "Tiyu Xilu",
  广州塔: "Canton Tower",
  白云公园: "Baiyun Park",
  华南植物园: "South China Botanical Garden",
  白云湖: "Baiyun Lake",
  大朗: "Dalang",
  广州站: "Guangzhou Station",
  广州北站: "Guangzhou North",
  广州南站: "Guangzhou South",
  龙归: "Longgui",
  高增: "Gaozeng",
  人和: "Renhe",
  黄边: "Huangbian",
  石马: "Shima",
  大源: "Dayuan",
  水沥: "Shuili",
  梅花园: "Meihuayuan",
  鹤龙: "Helong",
  广州东站: "Guangzhou East",
  珠江新城: "Zhujiang New Town",
  中山大学: "Sun Yat-sen University",
  机场南站: "Airport South",
  机场北站: "Airport North",
  打车: "Taxi",
  地铁: "Metro",
  自驾: "Drive",
  步行: "Walk",
  "停车与换乘 · 示意层": "Parking & transfers",
  "机场北站 · 交通中心": "Airport North · Transport hub",
  "到达 · 接驳与远机位": "Arrivals & bus gates",
  候机与中转: "Gates & transfers",
  "出发大厅 · 值机与东指廊": "Departures & east piers",
  餐饮与候机: "Dining & gates",
  分层总览: "All floors",
  国内摆渡: "Domestic bus gates",
  国际摆渡: "International bus gates",
  西六: "West 6",
  东六: "East 6",
  西五: "West 5",
  东五: "East 5",
  西四: "West 4",
  东四: "East 4",
  北指廊: "North pier",
  国内值机: "Domestic check-in",
  国际值机: "International check-in",
  中庭: "Atrium",
  东六指廊: "East 6 pier",
  东五指廊: "East 5 pier",
  东指廊自动步道: "East moving walk",
  西指廊自动步道: "West moving walk",
  自动步道: "Moving walk",
  北连廊: "North link",
  西侧: "West",
  东侧: "East",
  中央: "Central",
  西区: "West",
  东区: "East",
  出发大厅: "Departures",
  停车场: "parking",
  无障碍停车位: "accessible parking",
  停车区: "parking",
  无障碍车位: "Accessible parking",
  连廊: "link",
  直梯旁: "lift lobby",
  直梯: "Lift",
  扶梯: "Escalator",
  楼梯: "Stairs",
  停用: "Closed",
  入楼初检: "Entry screening",
  初检: "screening",
  轮椅服务点: "Wheelchair station",
  行李车取还点: "Trolley station",
  轮椅: "Wheelchair",
  行李车: "Trolley",
  停车缴费机: "parking payment",
  换乘服务台: "transfer desk",
  出租车候车区: "taxi rank",
  出租车候车: "Taxi rank",
  到达口: "arrivals exit",
  换乘区: "transfer area",
  出站口: "station exit",
  值机区: "check-in",
  安检前: "before security",
  地铁出站: "Metro exit",
  "地铁 3 号线 · 机场北": "Metro 3 · Airport North",
  城际换乘: "Rail transfers",
  地铁连廊: "Metro link",
  接驳车下客点: "Shuttle drop-off",
  巴士下客点: "Bus drop-off",
  交通中心换乘厅: "Transfer hall",
  接驳大厅: "Shuttle hall",
  交通中心: "Transport hub",
  出租车下客: "Taxi drop-off",
  下客: "drop-off",
  无障碍卫生间: "Accessible restroom",
  轮椅服务台: "Wheelchair desk",
  便利店: "Convenience store",
  交通问询: "Transport information",
  咖啡外带: "Coffee to go",
  母婴室: "Baby care",
  饮水点: "Drinking water",
  急救: "First aid",
  医疗急救: "First aid",
  药房: "Pharmacy",
  接驳问询: "Shuttle information",
  轻食烘焙: "Bakery",
  行李查询: "Baggage enquiries",
  无障碍接驳: "Accessible shuttle",
  特殊旅客服务: "Special assistance",
  低位值机援助: "Accessible check-in help",
  自助值机: "Self check-in",
  航班问询: "Flight information",
  家庭卫生间: "Family restroom",
  超规行李: "Oversized bags",
  天空舞台: "Sky Stage",
  行前便利店: "Travel essentials",
  候检咖啡: "Before Security Café",
  证件咨询: "Document help",
  茶水间: "Water station",
  行李托运: "Bag drop",
  低位值机: "Accessible check-in",
  人工值机: "Check-in desk",
  海关通道: "Customs",
  出境边检: "Passport control",
  国内安检前: "Before domestic security",
  国际联检前: "Before international checks",
  国内安检: "Domestic security",
  国际安检: "International security",
  国际联检: "International checks",
  候机厅: "Departure lounge",
  候机区: "waiting area",
  书与旅行: "Books & Travel",
  贵宾休息室: "Premium lounge",
  云间咖啡: "Cloud Café",
  岭南手信: "Lingnan Gifts",
  充电区: "Charging",
  轮椅协助: "Wheelchair assistance",
  粤式茶餐厅: "Canton Café",
  低位问询台: "Accessible information desk",
  中转自助查询: "Transfer kiosk",
  东北中转服务: "Northeast transfers",
  东六咖啡: "East 6 Café",
  东五便利店: "East 5 market",
  东廊饮水点: "East water station",
  西廊无障碍卫生间: "West accessible restroom",
  西廊茶点: "West refreshments",
  岭南面馆: "Lingnan Noodles",
  东廊卫生间: "East restroom",
  西北急救站: "Northwest first aid",
  西四便利店: "West 4 market",
  北连廊卫生间: "North restroom",
  北连廊咖啡: "North Café",
  北连廊商店: "North shop",
  东五饮水点: "East 5 water station",
  东四咖啡: "East 4 Café",
  东四卫生间: "East 4 restroom",
  中庭休息区: "Atrium seating",
  南风餐厅: "South Wind Restaurant",
  自助查询: "Information kiosk",
  清晨面包房: "Morning Bakery",
  急救站: "First aid",
  登机核验: "boarding check",
  自助托运: "Self bag drop",
  证件核验: "Document check",
  与托运: "& bag drop",
  无障碍通道: "Step-free lane",
  调整位置: "New position",
  已走路段: "Completed walk",
  行李提取: "Baggage claim",
  接驳巴士: "Shuttle bus",
  轮椅服务: "Wheelchairs",
  行李推车: "Trolleys",
  出发: "Departures",
  "地铁  3号线": "Metro Line 3",
  低位: "Accessible",
  托运: "Bags",
  国内出发: "Domestic departures",
  国际出发: "International departures",
  值机: "Check-in",
  国内: "Domestic",
  国际: "International",
  摆渡车登机: "Board by bus",
  经廊桥登机: "Board via bridge",
  行李: "Baggage",
  "出租车 · TAXI": "TAXI",
  "↑ 国内安检 · DOMESTIC": "↑ Domestic security",
  "↑ 国际联检 · INTERNATIONAL": "↑ International checks",
  "↓ 到达 · ARRIVALS": "↓ ARRIVALS",
  "P  西区 · WEST": "P WEST",
  "P  东区 · EAST": "P EAST",
  值机柜台: "Check-in desks",
  岛: "island",
  可用: "Available",
  安检后: "airside",
  全部: "All",
  餐饮: "Dining",
  充电: "Charging",
  卫生间: "Restrooms",
  取还设备: "Equipment",
  无障碍: "Accessible",
  交通: "Transport",
  值机与安检: "Check-in & security",
  旅客服务: "Services",
  购物休息: "Shopping & lounges",
  登机口: "Gate",
  国内候机区: "Domestic gates",
  国际候机区: "International gates",
  远机位摆渡车: "Bus gates",
  摆渡候机区: "bus gates",
  国内安检区: "Domestic security",
  国际联检区: "International checks",
  中央大厅: "Central hall",
  "出发车道 · 下客区": "Departures · drop-off",
  "出发入口 · 初检区": "Departures · entry screening",
  国内值机区: "Domestic check-in",
  国际值机区: "International check-in",
};
const tokens = new RegExp(
  Object.keys(labels)
    .sort((a, b) => b.length - a.length)
    .join("|"),
  "gu",
);

// Only map catalogue labels are processed here. Never translate user text, IDs or coordinates.
export function mapEnglish(value: string) {
  if (!/[\u3400-\u9fff]/.test(value)) return value;
  if (labels[value]) return labels[value];
  return value
    .replace(/(\d+) 号门/g, "Door $1 ")
    .replace(/(\d+) 号(?:行李)?转盘/g, "Belt $1")
    .replace(/([A-Z]) 岛/g, "Island $1 ")
    .replace(/(\d+) [台辆]/g, "$1")
    .replace(tokens, (word) => " " + labels[word] + " ")
    .replace(/\s+/g, " ")
    .trim();
}
export const label = (text: string) => (english() ? mapEnglish(text) : text);

type Description = {
  kind: string;
  note?: string;
  desc?: string;
  minutes?: number;
  next_floor?: string;
  service_s?: number;
};
const hints: Record<string, string> = {
  parking:
    "Follow the marked pedestrian route to the transport hub. Watch for cars.",
  screen:
    "Follow the entry check signs. You still need to pass security before boarding.",
  wheelchair:
    "Arrange assistance with your airline in advance. Check in with staff on arrival.",
  trolley: "Pick up or return a trolley here. Return it before security.",
  taxi: "Use the marked taxi area. Departures drop-off is on 3F.",
  carousel: "Check the arrivals screen for your baggage belt.",
  walkway:
    "Use the parallel walkway if required. Follow signs for mobility aids.",
  train:
    "Follow signs for Airport North on Metro Line 3 and the T2 transport hub.",
  bus: "Walk from the shuttle stop to the transfer hall.",
  door: "Follow the departures signs and check your flight on the displays.",
  lift: "Use the lift for a step-free transfer between floors.",
  escalator: "Use the lift if you need step-free access.",
  stairs: "Use the lift if you need step-free access.",
  checkin: "Have your ID ready. Confirm your counter with the airline.",
  bag: "Follow the signs for baggage services and keep your bag receipt.",
  security:
    "Have your ID and boarding pass ready. Follow staff instructions at security.",
  customs:
    "Follow the declaration signs and ask staff if you have goods to declare.",
  border: "Show your passport and boarding pass at passport control.",
  wait: "Watch the displays and listen for your boarding group.",
  gate: "Join your boarding group and show your boarding pass and ID.",
  wc: "Use the signed restroom entrance. Check the facilities on site.",
  pharmacy: "For urgent help, contact airport staff or call 120 in China.",
  water: "Follow the signs to the drinking water station.",
  family: "Baby care and feeding facilities.",
  access: "Ask staff about accessible services and assistance.",
  kiosk: "Use the self-service kiosk or ask staff for help.",
  relocate: "Rejoin the route from your new position.",
  walk: "Continue along the marked route.",
};
export function describe(p: Description) {
  if (!english()) return p.desc ?? p.note ?? "";
  const note = p.desc ?? p.note ?? "";
  if (p.next_floor)
    return (
      "Take the " +
      ({ lift: "lift", escalator: "escalator", stairs: "stairs" }[p.kind] ??
        "connection") +
      " to " +
      p.next_floor +
      "."
    );
  const queue = note.match(/模拟排队 (\d+)/);
  if (queue)
    return (
      "Allow " +
      queue[1] +
      " min in line and 2 min at the desk. " +
      (note.includes("行李交运")
        ? "Keep your bag receipt."
        : "Check the counter with your airline.")
    );
  const distance = note.match(/步行约 (\d+) 米/);
  return (
    (distance ? "Walk about " + distance[1] + " m. " : "") +
    (hints[p.kind] ??
      "Demo location. Check signs and opening hours at the airport.")
  );
}
