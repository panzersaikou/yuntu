import type { Floor, Location } from "../indoor/plan";
import { english } from "../language";

export type Device = "trolley" | "wheelchair";
export const equipmentName = { trolley: "行李车", wheelchair: "轮椅" };
export type Position = { floor: Floor; x: number; z: number };
type Loan = Position & {
  id: string;
  loan_id: string;
  kind: Device;
  station_id: string;
};
export type Stock = {
  stations: { id: string; available: number }[];
  held: Loan | null;
};
export type Equipment = {
  counts: Record<string, number>;
  held: Loan | null;
  busy: boolean;
  error: string;
  notice: string;
  refresh(): void;
  indoor: boolean;
  target?: string;
  arrived: boolean;
  resumeOnly?: boolean;
  visit(p: Location): void;
  confirm(p: Location): void;
  skip(): void;
};
export function equipmentMessage(text: string) {
  if (!english()) return text;
  const messages: Record<string, string> = {
    "无法同步库存，请刷新重试。": "Stock is out of sync. Refresh to try again.",
    "已领取，随行时将优先走直梯。":
      "Picked up. Your route will prioritise lifts.",
    "已归还，本站库存已更新。": "Returned. Station stock updated.",
    "请核对最新库存后重试。": "Refresh stock and try again.",
    "请先归还正在使用的设备。": "Return your current equipment first.",
    "此处暂时没有可借设备，请选择其他取还点。":
      "Nothing available here. Choose another station.",
    "请在同类设备的取还点归还。":
      "Use a return point for the same type of equipment.",
    "行李车不能进入安检后区域，请在安检前归还。":
      "Return trolleys before security.",
    "当前借用已失效，请刷新设备状态。":
      "This loan has expired. Refresh your equipment status.",
    "未找到该取还点，请刷新地图。": "Station not found. Refresh the map.",
    "请刷新页面，重新进入行程。": "Reload the page to resume your trip.",
    "请先步行到所选取还点，再确认借还。":
      "Walk to the selected station before confirming.",
    "请先在同类设备取还点归还借用的设备。":
      "Return your current equipment at a matching station first.",
    "该取还点不在剩余行程可达的区域，请选择沿途的取还点。":
      "This station is outside the reachable area. Choose one along your route.",
    "调整次数过多，请重新开始行程。":
      "Too many changes. Please restart the trip.",
  };
  return (
    messages[text] ??
    (/[㐀-鿿]/.test(text) ? "Check your equipment status and refresh." : text)
  );
}
