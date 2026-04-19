const DEFAULT_TZ = "Asia/Shanghai";

function toDate(date: Date | number): Date {
  return typeof date === "number" ? new Date(date) : date;
}

interface TzParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function getTzParts(date: Date, tz: string): TzParts {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const get = (type: string) => {
    const p = parts.find((x) => x.type === type);
    if (!p) throw new Error(`missing ${type} in tz parts`);
    return Number(p.value);
  };
  const hourRaw = get("hour");
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: hourRaw === 24 ? 0 : hourRaw,
    minute: get("minute"),
    second: get("second"),
  };
}

function zonedTimeToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  tz: string
): number {
  const asUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  const parts = getTzParts(new Date(asUtc), tz);
  const tzRebuilt = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second
  );
  return asUtc - (tzRebuilt - asUtc);
}

export function toUnixSeconds(date: Date | number): number {
  return Math.floor(toDate(date).getTime() / 1000);
}

export function toUnixMillisString(date: Date | number): string {
  return String(toDate(date).getTime());
}

export function alignToDayStart(date: Date | number, tz: string = DEFAULT_TZ): number {
  const parts = getTzParts(toDate(date), tz);
  const ms = zonedTimeToUtcMs(parts.year, parts.month, parts.day, 0, 0, 0, tz);
  return Math.floor(ms / 1000);
}

export function alignToDayEnd(date: Date | number, tz: string = DEFAULT_TZ): number {
  const parts = getTzParts(toDate(date), tz);
  const ms = zonedTimeToUtcMs(parts.year, parts.month, parts.day, 23, 59, 59, tz);
  return Math.floor(ms / 1000);
}

export function alignToHalfDay(
  date: Date | number,
  half: "AM" | "PM",
  tz: string = DEFAULT_TZ
): number {
  const parts = getTzParts(toDate(date), tz);
  const hour = half === "AM" ? 0 : 12;
  const ms = zonedTimeToUtcMs(parts.year, parts.month, parts.day, hour, 0, 0, tz);
  return Math.floor(ms / 1000);
}
