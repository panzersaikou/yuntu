import type { Kind } from "../indoor/plan";
import type { Trip } from "./journey";

// The setup sentence never leaves this device. Keep these same stop names in
// the local chat so a follow-up can refer to the most recent proposal.
const places: [Kind, RegExp, number][] = [
  [
    "pharmacy",
    /受伤|流血|医疗|急救|医务|摔伤|first aid|injur|medical|bleeding|hurt|emergency|\bAED\b/i,
    15,
  ],
  [
    "wc",
    /厕所|洗手间|卫生间|如厕|\bwc\b|restroom|toilet|bathroom|washroom/i,
    5,
  ],
  ["duty", /免税|duty[ -]?free/i, 10],
  ["cafe", /咖啡|拿铁|美式|卡布奇诺|coffee|latte|cappuccino|caf[eé]/i, 10],
  [
    "food",
    /吃|用餐|餐厅|面馆|food|\beat\b|lunch|dinner|meal|restaurant|breakfast|hungry/i,
    25,
  ],
  ["charge", /充电|charg(e|ing)/i, 10],
  ["water", /喝水|饮水|接水|打水|water/i, 2],
  ["lounge", /休息|歇一?会|坐一?会|lounge|\brest\b|take a break/i, 10],
  ["family", /母婴|哺乳|换尿布|nursery|nursing|baby care/i, 8],
  ["shop", /商店|购物|买东西|shop/i, 10],
];
const no =
  /不想|不用|不要|不需要|不喝|不去|不吃|不逛|不打算|取消|跳过|没有|不坐|无需|没带|\b(?:no|not|never|skip|without|avoid|cancel|don['’]?t|can['’]?t)\b/i;
export function skipsCoffee(text: string) {
  return /(?:不想|不用|不要|不需要|不喝|不去|取消|跳过|不再|别喝|放弃).{0,10}(?:咖啡|拿铁|美式|卡布奇诺)|(?:咖啡|拿铁|美式|卡布奇诺).{0,8}(?:算了|不喝|不要|取消|不用|不去了)|\b(?:no|skip|cancel|remove|without|don['’]?t want|forget|drop)\b.{0,22}\b(?:coffee|latte|cappuccino|caf[eé])/i.test(
    text,
  );
}
export function category(text: string) {
  const hit = places.find(([, pattern]) => pattern.test(text))?.[0];
  if (hit === "wc" || hit === "pharmacy") return hit;
  if (/轮椅|wheelchair/i.test(text)) return "wheelchair";
  if (/推车|行李车|trolley|luggage cart|baggage cart/i.test(text))
    return "trolley";
  return hit;
}
export function stopMinutes(text: string, kind: Kind) {
  const match = text.match(/(\d+)\s*(?:分|min)/i);
  if (match) return Math.min(90, Math.max(1, Number(match[1])));
  if (/半小时|half an hour/i.test(text)) return 30;
  return places.find(([k]) => k === kind)?.[2] ?? 10;
}
type Wish = { kind: Kind; minutes: number; afterSecurity?: boolean };
export function readWishes(text: string) {
  const changes: Partial<Trip> = {};
  const visits = new Map<Kind, Wish>();
  let afterSecurity: boolean | undefined;
  // Separate requests before attributing negations and durations.
  for (const clause of text.split(
    /[，。,.；;、!?！？\n]|然后|再去|但是|还要|顺便|以及|和|\b(?:and|then|but|also)\b/i,
  )) {
    const negative = no.test(clause);
    if (/安检后|过完安检|过了安检|after (?:the )?security/i.test(clause))
      afterSecurity = true;
    if (/安检前|before (?:the )?security/i.test(clause)) afterSecurity = false;
    if (/轮椅|wheelchair/i.test(clause)) changes.chair = !negative;
    if (/直梯|无台阶|无障碍|step[- ]free|elevator|\blift\b/i.test(clause))
      changes.stepFree = !negative;
    if (
      /不走楼梯|不爬楼梯|走不了楼梯|(?:avoid|no|without) (?:the )?(?:steps|stairs)/i.test(
        clause,
      )
    )
      changes.stepFree = true;
    if (/慢一点|慢慢|走得慢|走不快|slow(ly|er)?\b|gentle pace/i.test(clause))
      changes.relaxed = true;
    if (/托运|check(?:ed|ing)? (?:a |my |in )?(?:bag|luggage)/i.test(clause))
      changes.bag = !negative && !/不托运|没[有]?托运/.test(clause);
    if (
      /已.*值机|网上值机|线上值机|checked[ -]in|online check[ -]?in/i.test(
        clause,
      )
    )
      changes.online = !negative && !/没.*值机/.test(clause);
    if (!negative) {
      if (/地铁|metro|subway/i.test(clause)) changes.travel = "transit";
      if (/打车|出租车|taxi|cab\b/i.test(clause)) changes.travel = "taxi";
      if (/自驾|开车|driv(?:e|ing)/i.test(clause)) changes.travel = "driving";
    }
    const matches = places
      .map(([kind, pattern]) => ({ kind, i: clause.search(pattern) }))
      .filter(
        (m) =>
          m.i >= 0 &&
          !(m.kind === "shop" && /duty[ -]?free\s+shop/i.test(clause)),
      )
      .sort((a, b) => a.i - b.i);
    matches.forEach(({ kind, i }, n) => {
      const part = clause.slice(n === 0 ? 0 : i, matches[n + 1]?.i);
      if (no.test(part)) visits.delete(kind);
      else
        visits.set(kind, {
          kind,
          minutes: stopMinutes(part, kind),
          afterSecurity,
        });
    });
  }
  const priority = (k: Kind) => (k === "pharmacy" ? 0 : k === "wc" ? 1 : 2);
  return {
    changes,
    visits: [...visits.values()].sort(
      (a, b) => priority(a.kind) - priority(b.kind),
    ),
  };
}
