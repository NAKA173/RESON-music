import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  PLANS,
  calculateBetaScore,
  calculateScore,
  calculateTip,
  distributePool,
  monthKey,
  payoutDate,
  settleSupportPlus,
  subscriptionSplit,
  type Plan,
  type ScoreInput,
} from '../src/domain/finance';

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-12, `${actual} ≠ ${expected}`);
const score = (patch: Partial<ScoreInput> = {}) => calculateScore({ playedSeconds: 180, duration: 180, plan: 'standard', ...patch });

describe('料金と単発投げ銭', () => {
  it('v3.1 の料金・還元率・倍率を公開する', () => {
    assert.deepEqual(Object.values(PLANS).map(({ price, poolRate, tipRate, weight }) => [price, poolRate, tipRate, weight]), [
      [0, 0.7, 0.15, 0.4], [750, 0.75, 0.08, 1], [250, 0.8, 0.06, 0.7], [1_000, 0.8, 0.036, 1.3],
    ]);
    assert.ok(Object.isFrozen(PLANS) && Object.values(PLANS).every(Object.isFrozen));
  });

  it('月額の整数例と合計額が一致する', () => {
    assert.deepEqual(subscriptionSplit('free'), { gross: 0, artist: 0, platform: 0 });
    assert.deepEqual(subscriptionSplit('standard'), { gross: 750, artist: 562, platform: 188 });
    assert.deepEqual(subscriptionSplit('student'), { gross: 250, artist: 200, platform: 50 });
    assert.deepEqual(subscriptionSplit('support_plus'), { gross: 1_000, artist: 800, platform: 200 });
    for (const plan of Object.keys(PLANS) as Plan[]) {
      const split = subscriptionSplit(plan);
      assert.equal(split.artist + split.platform, split.gross);
    }
  });

  it('手数料を整数円で切り上げ、受取額と合計する', () => {
    assert.deepEqual(calculateTip(100, 'free'), { gross: 100, fee: 15, net: 85 });
    assert.deepEqual(calculateTip(101, 'standard'), { gross: 101, fee: 9, net: 92 });
    assert.deepEqual(calculateTip(101, 'student'), { gross: 101, fee: 7, net: 94 });
    assert.deepEqual(calculateTip(101, 'support_plus'), { gross: 101, fee: 4, net: 97 });
    assert.deepEqual(calculateTip(100_000, 'support_plus'), { gross: 100_000, fee: 3_600, net: 96_400 });
    for (const plan of Object.keys(PLANS) as Plan[]) {
      const result = calculateTip(9_999, plan);
      assert.equal(result.net + result.fee, result.gross);
      assert.ok(Number.isInteger(result.net) && Number.isInteger(result.fee));
    }
  });

  it('本番下限・上限・整数・有限値・プランを検証する', () => {
    for (const amount of [0, 50, 99, -100, 100.1, 100_001, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      assert.throws(() => calculateTip(amount, 'standard'));
    }
    assert.throws(() => calculateTip('100' as never, 'standard'));
    for (const plan of ['invalid', '__proto__', null, 0]) {
      assert.throws(() => calculateTip(100, plan as never));
      assert.throws(() => subscriptionSplit(plan as never));
    }
  });
});

describe('Support+ の月次精算', () => {
  it('仕様の850円例を31円の手数料・819円の受取にする', () => {
    const entries = [50, 50, 50, 100, 100, 500].map((amount, index) => ({ id: `tip-${index}`, artistId: 'artist', amount }));
    assert.deepEqual(settleSupportPlus(entries), {
      gross: 850, fee: 31, net: 819,
      allocations: [{ artistId: 'artist', gross: 850, fee: 31, net: 819 }],
    });
  });

  it('単発見積の合計ではなく、月間合計で一度だけ切り上げる', () => {
    const entries = ['c', 'a', 'b'].map((artistId) => ({ id: `tip-${artistId}`, artistId, amount: 100 }));
    const result = settleSupportPlus(entries);
    assert.equal(result.fee, 11);
    assert.equal(entries.reduce((sum, entry) => sum + calculateTip(entry.amount, 'support_plus').fee, 0), 12);
    assert.deepEqual(result.allocations, [
      { artistId: 'a', gross: 100, fee: 4, net: 96 },
      { artistId: 'b', gross: 100, fee: 4, net: 96 },
      { artistId: 'c', gross: 100, fee: 3, net: 97 },
    ]);
    assert.deepEqual(settleSupportPlus([...entries].reverse()), result);
  });

  it('複数アーティスト・複数件でも総額と手数料・受取の保存則を満たす', () => {
    const entries = [
      { id: '1', artistId: 'a', amount: 101 }, { id: '2', artistId: 'a', amount: 379 },
      { id: '3', artistId: 'b', amount: 100 }, { id: '4', artistId: 'c', amount: 3_330 },
      { id: '5', artistId: 'd', amount: 1 },
    ];
    const result = settleSupportPlus(entries);
    assert.equal(result.allocations.reduce((sum, item) => sum + item.gross, 0), result.gross);
    assert.equal(result.allocations.reduce((sum, item) => sum + item.fee, 0), result.fee);
    assert.equal(result.allocations.reduce((sum, item) => sum + item.net, 0), result.net);
    for (const allocation of result.allocations) {
      assert.equal(allocation.gross, allocation.fee + allocation.net);
      assert.ok(Number.isInteger(allocation.net) && allocation.net >= 0);
    }
    assert.equal(result.gross, result.fee + result.net);
  });

  it('空の台帳は0円として扱い、安全な整数の上限でも精度を保つ', () => {
    assert.deepEqual(settleSupportPlus([]), { gross: 0, fee: 0, net: 0, allocations: [] });
    const result = settleSupportPlus([{ id: 'large', artistId: 'a', amount: Number.MAX_SAFE_INTEGER }]);
    const exactFee = Number((BigInt(Number.MAX_SAFE_INTEGER) * 36n + 999n) / 1_000n);
    assert.equal(result.fee, exactFee);
    assert.equal(result.net + result.fee, Number.MAX_SAFE_INTEGER);
  });

  it('二重計上と不正な金額・識別子を拒否する', () => {
    const valid = { id: 'tip', artistId: 'a', amount: 100 };
    assert.throws(() => settleSupportPlus([valid, valid]), /重複/);
    for (const amount of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '100']) {
      assert.throws(() => settleSupportPlus([{ ...valid, amount: amount as never }]));
    }
    for (const id of ['', ' ', ' padded ', null, 123]) {
      assert.throws(() => settleSupportPlus([{ ...valid, id: id as never }]));
      assert.throws(() => settleSupportPlus([{ ...valid, artistId: id as never }]));
    }
    assert.throws(() => settleSupportPlus(null as never));
    assert.throws(() => settleSupportPlus([null as never]));
    assert.throws(() => settleSupportPlus([{ ...valid, amount: Number.MAX_SAFE_INTEGER }, { ...valid, id: 'second', amount: 1 }]));
  });
});

describe('サポートスコア', () => {
  it('再生時間40%・応援35%・完聴25%を計算する', () => {
    const result = score({ playedSeconds: 1_800, duration: 3_600, supports: 10, boosts: 2, validPlays: 100, completedPlays: 60 });
    near(result.playTimeScore, 0.5);
    near(result.supportRate, 0.14);
    near(result.completionRate, 0.6);
    near(result.rawScore, 0.399);
  });

  it('30秒未満を除き、30秒と半分ちょうどの境界を区別する', () => {
    assert.equal(score({ playedSeconds: 29.999, duration: 200 }).secFactor, 0);
    assert.equal(score({ playedSeconds: 30, duration: 200 }).secFactor, 0.5);
    assert.equal(score({ playedSeconds: 99.999, duration: 200 }).secFactor, 0.5);
    assert.equal(score({ playedSeconds: 100, duration: 200 }).secFactor, 1);
    assert.equal(score({ playedSeconds: 30, duration: 60 }).secFactor, 1);
    assert.equal(score({ playedSeconds: 20, duration: 40 }).secFactor, 0);
    assert.equal(score({ playedSeconds: 20, duration: 20 }).rawScore, 0);
    near(score({ playedSeconds: 30, duration: 200 }).playTimeScore, 30 * 0.5 / 3_600);
  });

  it('プラン倍率・創設加算とAI優先を適用する', () => {
    for (const [plan, weight] of [['free', 0.4], ['standard', 1], ['student', 0.7], ['support_plus', 1.3]] as const) {
      const result = score({ playedSeconds: 3_600, duration: 3_600, plan });
      assert.equal(result.weight, weight);
      near(result.playTimeScore, weight);
      assert.equal(score({ plan, isAi: true, founding: true }).weight, 0.1);
    }
    assert.equal(score({ plan: 'free', founding: true }).weight, 0.6);
    assert.equal(score({ plan: 'student', founding: true }).weight, 0.9);
    assert.equal(score({ plan: 'support_plus', founding: true }).weight, 1.5);
  });

  it('ブーストは2倍で、応援度が1を超える場合も切り捨てない', () => {
    assert.equal(score({ supports: 2, boosts: 3, validPlays: 4 }).supportRate, 2);
  });

  it('単一再生の既定値と0件の集計を扱う', () => {
    assert.equal(score().completionRate, 1);
    assert.equal(score({ playedSeconds: 179 }).completionRate, 0);
    const zero = score({ playedSeconds: 0, validPlays: 0, completedPlays: 0, supports: 4, boosts: 3 });
    assert.equal(zero.supportRate, 0);
    assert.equal(zero.completionRate, 0);
    assert.equal(zero.rawScore, 0);
    for (const value of Object.values(zero)) assert.ok(Number.isFinite(value));
  });

  it('不正な秒数・件数・比率・型を拒否する', () => {
    for (const patch of [
      { duration: 0 }, { duration: -1 }, { duration: NaN }, { playedSeconds: -1 }, { playedSeconds: 181 },
      { playedSeconds: Infinity }, { supports: -1 }, { supports: 1.5 }, { boosts: Number.MAX_SAFE_INTEGER + 1 },
      { validPlays: -1 }, { validPlays: 1, completedPlays: 2 }, { completedPlays: 0.5 },
      { isAi: 'false' }, { founding: 1 }, { plan: '__proto__' }, { supports: null },
    ]) assert.throws(() => score(patch as never));
    assert.throws(() => calculateScore(null as never));
  });
});

describe('共有プールの整数円分配', () => {
  it('端数を最大剰余方式で配り、入力順から独立する', () => {
    const artists = ['c', 'b', 'a'].map((id) => ({ id, score: 1, eligible: true }));
    const result = distributePool(100, artists);
    assert.deepEqual(result.map(({ artistId, amount }) => [artistId, amount]), [['c', 33], ['b', 33], ['a', 34]]);
    const reversed = distributePool(100, [...artists].reverse());
    assert.deepEqual([...result].sort((a, b) => a.artistId.localeCompare(b.artistId)), [...reversed].sort((a, b) => a.artistId.localeCompare(b.artistId)));
    assert.equal(result.reduce((sum, item) => sum + item.amount, 0), 100);
    near(result.reduce((sum, item) => sum + item.share, 0), 1);
  });

  it('資格なし・0スコアへ配分せず、10進の比率を保つ', () => {
    const result = distributePool(1_000, [
      { id: 'a', score: 0.1, eligible: true }, { id: 'b', score: 0.2, eligible: true },
      { id: 'c', score: 0.7, eligible: true }, { id: 'new', score: 999, eligible: false }, { id: 'zero', score: 0, eligible: true },
    ]);
    assert.deepEqual(result.map(({ amount }) => amount), [100, 200, 700, 0, 0]);
    assert.deepEqual(result.map(({ share }) => share), [0.1, 0.2, 0.7, 0, 0]);
  });

  it('空・0円・対象0件を扱い、未分配額を勝手に送らない', () => {
    assert.deepEqual(distributePool(100, []), []);
    assert.deepEqual(distributePool(100, [{ id: 'zero', score: 0, eligible: true }]), [{ artistId: 'zero', amount: 0, share: 0 }]);
    assert.deepEqual(distributePool(0, [{ id: 'a', score: 3, eligible: true }]), [{ artistId: 'a', amount: 0, share: 1 }]);
    assert.deepEqual(distributePool(100, [{ id: 'ineligible', score: 3, eligible: false }]), [{ artistId: 'ineligible', amount: 0, share: 0 }]);
  });

  it('極端なスコアと最大安全整数でも金額が溢れない', () => {
    const result = distributePool(Number.MAX_SAFE_INTEGER, [
      { id: 'a', score: 1e308, eligible: true }, { id: 'b', score: 1e308, eligible: true }, { id: 'tiny', score: 1e-308, eligible: true },
    ]);
    assert.equal(result.reduce((sum, item) => sum + item.amount, 0), Number.MAX_SAFE_INTEGER);
    assert.equal(result[0].amount, 4_503_599_627_370_496);
    assert.equal(result[1].amount, 4_503_599_627_370_495);
    assert.equal(result[2].amount, 0);
    for (const item of result) assert.ok(Number.isFinite(item.share) && Number.isSafeInteger(item.amount));
  });

  it('負数・非整数円・不正スコア・資格型・重複IDを拒否する', () => {
    for (const pool of [-1, 0.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => distributePool(pool, []));
    for (const score of [-1, Infinity, NaN, '1']) assert.throws(() => distributePool(100, [{ id: 'a', score: score as never, eligible: true }]));
    assert.throws(() => distributePool(100, [{ id: 'a', score: 1, eligible: 'true' as never }]));
    assert.throws(() => distributePool(100, [{ id: 'a', score: 1, eligible: true }, { id: 'a', score: 2, eligible: true }]), /重複/);
    assert.throws(() => distributePool(100, [{ id: '', score: 1, eligible: true }]));
    assert.throws(() => distributePool(100, null as never));
    assert.throws(() => distributePool(100, [null as never]));
  });
});

describe('β版とJSTの月次締め', () => {
  it('β版は2指標を半分ずつ反映する', () => {
    assert.equal(calculateBetaScore(0, 0), 0);
    assert.equal(calculateBetaScore(4, 0.2), 2.1);
    assert.equal(calculateBetaScore(1e308, 1e308), 1e308);
    assert.throws(() => calculateBetaScore(-1, 1));
    assert.throws(() => calculateBetaScore(1, NaN));
    assert.throws(() => calculateBetaScore('1' as never, 1));
  });

  it('UTCと異なるJST月境界を判定する', () => {
    const before = new Date('2026-10-31T14:59:59.999Z');
    const after = new Date('2026-10-31T15:00:00.000Z');
    assert.equal(monthKey(before), '2026-10');
    assert.equal(monthKey(after), '2026-11');
    assert.equal(payoutDate(before), '2026-11-15');
    assert.equal(payoutDate(after), '2026-12-15');
    assert.equal(before.toISOString(), '2026-10-31T14:59:59.999Z');
  });

  it('年末と閏月にも翌月15日を返す', () => {
    assert.equal(payoutDate(new Date('2026-12-31T14:59:59Z')), '2027-01-15');
    assert.equal(payoutDate(new Date('2026-12-31T15:00:00Z')), '2027-02-15');
    assert.equal(payoutDate(new Date('2028-02-29T14:59:59Z')), '2028-03-15');
    assert.equal(monthKey(new Date('2026-01-31T15:00:00Z')), '2026-02');
  });

  it('無効な日時と日時以外の入力を拒否する', () => {
    for (const value of [new Date('invalid'), null, '2026-10-01', 0]) {
      assert.throws(() => monthKey(value as never));
      assert.throws(() => payoutDate(value as never));
    }
    assert.throws(() => monthKey(new Date(8_640_000_000_000_000)));
    assert.throws(() => payoutDate(new Date('9999-12-01T00:00:00Z')));
  });
});
