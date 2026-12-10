import type { Plan } from '../types';

export type { Plan } from '../types';

export type PlanDetails = Readonly<{
  name: string;
  price: number;
  poolRate: number;
  tipRate: number;
  weight: number;
}>;

/** Free の poolRate は会費ではなく広告収益に対する還元率。 */
export const PLANS = Object.freeze({
  free: Object.freeze({ name: 'Free', price: 0, poolRate: 0.7, tipRate: 0.15, weight: 0.4 }),
  standard: Object.freeze({ name: 'Standard', price: 750, poolRate: 0.75, tipRate: 0.08, weight: 1 }),
  student: Object.freeze({ name: 'Student', price: 250, poolRate: 0.8, tipRate: 0.06, weight: 0.7 }),
  support_plus: Object.freeze({ name: 'Artist Support+', price: 1_000, poolRate: 0.8, tipRate: 0.036, weight: 1.3 }),
} satisfies Record<Plan, PlanDetails>);

export type TipEstimate = { gross: number; fee: number; net: number };
export type SupportPlusEntry = { id: string; artistId: string; amount: number };
export type SupportPlusAllocation = { artistId: string; gross: number; fee: number; net: number };
export type SupportPlusSettlement = TipEstimate & { allocations: SupportPlusAllocation[] };
export type ScoreInput = {
  playedSeconds: number;
  duration: number;
  plan: Plan;
  isAi?: boolean;
  supports?: number;
  boosts?: number;
  validPlays?: number;
  completedPlays?: number;
  /** 創設特典の有効期限は呼び出し側で判定する。AI 楽曲には適用しない。 */
  founding?: boolean;
};
export type ScoreResult = {
  playTimeScore: number;
  supportRate: number;
  completionRate: number;
  rawScore: number;
  weight: number;
  secFactor: number;
};
export type PoolArtist = { id: string; score: number; eligible: boolean };
export type PoolAllocation = { artistId: string; amount: number; share: number };

const MAX_SAFE_YEN = BigInt(Number.MAX_SAFE_INTEGER);
const TIP_BASIS_POINTS: Record<Plan, bigint> = { free: 1_500n, standard: 800n, student: 600n, support_plus: 360n };
const POOL_PERCENT: Record<Plan, bigint> = { free: 70n, standard: 75n, student: 80n, support_plus: 80n };
const JST_OFFSET_MS = 9 * 60 * 60 * 1_000;

function assertPlan(value: unknown): asserts value is Plan {
  if (typeof value !== 'string' || !Object.hasOwn(PLANS, value)) {
    throw new TypeError('有効なプランを指定してください。');
  }
}

function assertFiniteNonNegative(value: unknown, label: string): asserts value is number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${label}は有限の数値で指定してください。`);
  }
  if (value < 0) throw new RangeError(`${label}は0以上で指定してください。`);
}

function assertInteger(value: unknown, label: string, minimum = 0, maximum = Number.MAX_SAFE_INTEGER): asserts value is number {
  assertFiniteNonNegative(value, label);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new RangeError(`${label}は${minimum}以上${maximum}以下の安全な整数で指定してください。`);
  }
}

function assertId(value: unknown, label: string): asserts value is string {
  if (typeof value !== 'string' || !value.trim() || value !== value.trim()) {
    throw new TypeError(`${label}は前後に空白のない文字列で指定してください。`);
  }
}

function assertRecord(value: unknown, label: string): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${label}はオブジェクトで指定してください。`);
  }
}

function count(value: unknown, label: string, fallback: number): number {
  if (value === undefined) return fallback;
  assertInteger(value, label);
  return value;
}

function optionalBoolean(value: unknown, label: string): boolean {
  if (value === undefined) return false;
  if (typeof value !== 'boolean') throw new TypeError(`${label}は真偽値で指定してください。`);
  return value;
}

function toSafeYen(value: bigint): number {
  if (value < 0n || value > MAX_SAFE_YEN) throw new RangeError('合計金額が安全に扱える整数円の範囲を超えています。');
  return Number(value);
}

function ceilFraction(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator - 1n) / denominator;
}

/**
 * 通常プランの単発手数料、Support+ の単発見積を返す。
 * Support+ の確定精算には使用せず、同一利用者・同一 JST 月の全件を settleSupportPlus に渡す。
 */
export function calculateTip(amount: number, plan: Plan): TipEstimate {
  assertInteger(amount, '投げ銭額', 100, 100_000);
  assertPlan(plan);
  const fee = toSafeYen(ceilFraction(BigInt(amount) * TIP_BASIS_POINTS[plan], 10_000n));
  return { gross: amount, fee, net: amount - fee };
}

type IntegerWeight = { id: string; weight: bigint };

/** 最大剰余方式。剰余が同じ場合は ID の辞書順で決め、入力順で受取額が変わらない。 */
function apportion(total: bigint, items: IntegerWeight[]): Map<string, bigint> {
  const result = new Map(items.map(({ id }) => [id, 0n]));
  const denominator = items.reduce((sum, item) => sum + item.weight, 0n);
  if (total === 0n || denominator === 0n) return result;
  const quotas = items.map(({ id, weight }) => {
    const numerator = total * weight;
    return { id, amount: numerator / denominator, remainder: numerator % denominator };
  });
  let remaining = total - quotas.reduce((sum, item) => sum + item.amount, 0n);
  quotas.sort((a, b) => a.remainder === b.remainder
    ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    : (a.remainder > b.remainder ? -1 : 1));
  for (const item of quotas) {
    result.set(item.id, item.amount + (remaining > 0n ? 1n : 0n));
    if (remaining > 0n) remaining -= 1n;
  }
  return result;
}

/**
 * 同一 Support+ 利用者・同一 JST 月の台帳を精算する。期間の選別は呼び出し側の責任。
 * 3.6% を月次合計から一度だけ切り上げ、手数料をアーティスト別総額に比例配分する。
 * 仕様書の 50 円を含む既存台帳例にも対応するため、入力台帳は1円以上を許可する。
 */
export function settleSupportPlus(entries: SupportPlusEntry[]): SupportPlusSettlement {
  if (!Array.isArray(entries)) throw new TypeError('投げ銭台帳は配列で指定してください。');
  const entryIds = new Set<string>();
  const artistGross = new Map<string, bigint>();
  let gross = 0n;
  for (const entry of entries) {
    assertRecord(entry, '投げ銭台帳の項目');
    assertId(entry.id, '投げ銭 ID');
    assertId(entry.artistId, 'アーティスト ID');
    assertInteger(entry.amount, '投げ銭台帳の金額', 1);
    if (entryIds.has(entry.id)) throw new RangeError('投げ銭 ID が重複しています。');
    entryIds.add(entry.id);
    const amount = BigInt(entry.amount);
    gross += amount;
    toSafeYen(gross);
    artistGross.set(entry.artistId, (artistGross.get(entry.artistId) ?? 0n) + amount);
  }
  const fee = ceilFraction(gross * 36n, 1_000n);
  const fees = apportion(fee, [...artistGross].map(([id, weight]) => ({ id, weight })));
  const allocations = [...artistGross].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([artistId, amount]) => {
    const artistFee = fees.get(artistId) ?? 0n;
    return { artistId, gross: toSafeYen(amount), fee: toSafeYen(artistFee), net: toSafeYen(amount - artistFee) };
  });
  return { gross: toSafeYen(gross), fee: toSafeYen(fee), net: toSafeYen(gross - fee), allocations };
}

/** 単一再生の秒数と、同じ集計範囲の応援・有効再生・完聴件数からスコアを計算する。 */
export function calculateScore(input: ScoreInput): ScoreResult {
  assertRecord(input, 'スコア入力');
  assertFiniteNonNegative(input.playedSeconds, '再生秒数');
  assertFiniteNonNegative(input.duration, '楽曲の長さ');
  if (input.duration === 0 || input.playedSeconds > input.duration) {
    throw new RangeError('楽曲の長さは0より大きく、再生秒数以上で指定してください。');
  }
  assertPlan(input.plan);
  const isAi = optionalBoolean(input.isAi, 'AI 生成');
  const founding = optionalBoolean(input.founding, '創設特典');
  const secFactor = input.playedSeconds < 30 ? 0 : input.playedSeconds < input.duration / 2 ? 0.5 : 1;
  const validPlays = count(input.validPlays, '有効再生数', secFactor > 0 ? 1 : 0);
  const completedPlays = count(input.completedPlays, '完聴数', validPlays > 0 && input.playedSeconds === input.duration ? 1 : 0);
  if (completedPlays > validPlays) throw new RangeError('完聴数は有効再生数以下で指定してください。');
  const supports = count(input.supports, '応援数', 0);
  const boosts = count(input.boosts, 'ブースト数', 0);
  const weight = isAi ? 0.1 : (PLANS[input.plan].weight * 10 + (founding ? 2 : 0)) / 10;
  const playTimeScore = (input.playedSeconds / 3_600) * weight * secFactor;
  const supportRate = validPlays === 0 ? 0 : supports / validPlays + 2 * (boosts / validPlays);
  const completionRate = validPlays === 0 ? 0 : completedPlays / validPlays;
  const rawScore = playTimeScore * 0.4 + supportRate * 0.35 + completionRate * 0.25;
  return { playTimeScore, supportRate, completionRate, rawScore, weight, secFactor };
}

/** 有限の数値を、表示上の10進数を保つ整数係数と指数へ変換する。 */
function decimalParts(value: number): { coefficient: bigint; exponent: number } {
  const [mantissa, exponent = '0'] = value.toString().toLowerCase().split('e');
  const fractionLength = mantissa.includes('.') ? mantissa.length - mantissa.indexOf('.') - 1 : 0;
  return { coefficient: BigInt(mantissa.replace('.', '')), exponent: Number(exponent) - fractionLength };
}

/**
 * 対象アーティスト間で整数円を最大剰余方式により分配する。
 * eligible は累計100再生等の資格判定結果。対象スコアが全て0なら未分配のまま保持する。
 */
export function distributePool(pool: number, artists: PoolArtist[]): PoolAllocation[] {
  assertInteger(pool, '分配プール');
  if (!Array.isArray(artists)) throw new TypeError('アーティストは配列で指定してください。');
  const ids = new Set<string>();
  for (const artist of artists) {
    assertRecord(artist, 'アーティスト');
    assertId(artist.id, 'アーティスト ID');
    assertFiniteNonNegative(artist.score, 'アーティストのスコア');
    if (typeof artist.eligible !== 'boolean') throw new TypeError('分配対象の判定は真偽値で指定してください。');
    if (ids.has(artist.id)) throw new RangeError('アーティスト ID が重複しています。');
    ids.add(artist.id);
  }
  const eligible = artists.filter((artist) => artist.eligible && artist.score > 0);
  if (eligible.length === 0) return artists.map(({ id }) => ({ artistId: id, amount: 0, share: 0 }));
  const parts = eligible.map((artist) => ({ ...decimalParts(artist.score), id: artist.id }));
  const minimumExponent = parts.reduce((minimum, item) => Math.min(minimum, item.exponent), parts[0].exponent);
  const weights = parts.map(({ id, coefficient, exponent }) => ({ id, weight: coefficient * 10n ** BigInt(exponent - minimumExponent) }));
  const amounts = apportion(BigInt(pool), weights);
  const maximumScore = eligible.reduce((maximum, artist) => Math.max(maximum, artist.score), 0);
  const normalizedTotal = eligible.reduce((sum, artist) => sum + artist.score / maximumScore, 0);
  return artists.map(({ id, eligible: isEligible, score }) => ({
    artistId: id,
    amount: toSafeYen(amounts.get(id) ?? 0n),
    share: isEligible && score > 0 ? (score / maximumScore) / normalizedTotal : 0,
  }));
}

/** Standard の 562円 / 188円は仕様表に合わせ、プール額を切り捨てる。 */
export function subscriptionSplit(plan: Plan): { gross: number; artist: number; platform: number } {
  assertPlan(plan);
  const gross = PLANS[plan].price;
  const artist = toSafeYen(BigInt(gross) * POOL_PERCENT[plan] / 100n);
  return { gross, artist, platform: gross - artist };
}

export function calculateBetaScore(listeningPoints: number, supportRate: number): number {
  assertFiniteNonNegative(listeningPoints, 'リスニングポイント');
  assertFiniteNonNegative(supportRate, '応援度');
  return listeningPoints * 0.5 + supportRate * 0.5;
}

function jstMonth(date: Date): { year: number; month: number } {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) throw new TypeError('有効な日時を指定してください。');
  const shifted = new Date(date.getTime() + JST_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  if (!Number.isFinite(year) || year < 0 || year > 9_999) throw new RangeError('JST の西暦0年から9999年の日時を指定してください。');
  return { year, month: shifted.getUTCMonth() + 1 };
}

function formatMonth(year: number, month: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

export function monthKey(date: Date): string {
  const { year, month } = jstMonth(date);
  return formatMonth(year, month);
}

/** 入力日時を JST の締め月とし、その翌月15日の支払予定日を返す。 */
export function payoutDate(date: Date): string {
  const { year, month } = jstMonth(date);
  const nextYear = month === 12 ? year + 1 : year;
  if (nextYear > 9_999) throw new RangeError('支払予定日が扱える西暦の範囲を超えています。');
  return `${formatMonth(nextYear, month === 12 ? 1 : month + 1)}-15`;
}
