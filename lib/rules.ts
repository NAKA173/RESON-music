export const pointsRule = { version: "v5-beta-1", pool: 524, validPlaySeconds: 30 } as const;

export function splitPoints(secondsByArtist: Record<string, number>, pool: number = pointsRule.pool) {
  if (!Number.isSafeInteger(pool) || pool < 0) throw new RangeError("Invalid point pool");
  const entries = Object.entries(secondsByArtist).filter(([, seconds]) => Number.isSafeInteger(seconds) && seconds > 0);
  const seconds = entries.reduce((sum, [, value]) => sum + value, 0);
  const lines = entries.map(([artistId, time]) => ({
    artistId, seconds: time, amount: Number(BigInt(pool) * BigInt(time) / BigInt(seconds)),
  })).sort((a, b) => b.seconds - a.seconds || a.artistId.localeCompare(b.artistId));
  return { lines, fund: pool - lines.reduce((sum, line) => sum + line.amount, 0), seconds, total: pool, version: pointsRule.version };
}

export function isMinor(birthDate: string, now = new Date()) {
  const date = new Date(birthDate + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== birthDate) return true;
  const today = new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Tokyo",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
  const part = (type: string) => Number(today.find(value => value.type === type)?.value);
  const age = part("year") - date.getUTCFullYear();
  return age < 18 || (age === 18 && (part("month") * 100 + part("day") < (date.getUTCMonth() + 1) * 100 + date.getUTCDate()));
}

type Role = "artist" | "listener" | "admin";
export function dmPermission(input: {fromRole:Role;toRole:Role;fromMinor:boolean;toMinor:boolean;mutual:boolean;listenerAllowed:boolean;blocked:boolean}) {
  if (input.blocked || input.fromRole === "admin" || input.toRole === "admin") return false;
  if (input.fromRole === "artist" && input.toRole === "artist") return input.mutual;
  if (input.fromRole === "listener" && input.toRole === "artist") return input.listenerAllowed && !input.toMinor;
  if (input.fromRole === "artist") return false;
  return input.mutual && (!input.toMinor || input.fromMinor);
}
