// 출산전후휴가·배우자 출산휴가·육아휴직 급여 계산 (2027 기준)
// 근거: 고용보험법 제76조, 시행령 제95조·제95조의3·제101조, 고용노동부 고시 제2026-118호(상한, 2027-01-01~2027-12-31, 2026-12-30 고시)
// 2026년(고시 제2026-67호)은 90일 660만·배우자 1,684,210원이었다. 해마다 12월 말 새 고시 확인.
var MAN = 10000;
var MATERNITY = {           // 휴가 일수, 사업주가 통상임금 전액을 주는 앞부분 일수, 보험 상한(휴가 전체)
  single:  { days: 90,  first: 60, cap: 6750000 },
  preterm: { days: 100, first: 60, cap: 7500000 },
  multi:   { days: 120, first: 75, cap: 9000000 }
};
var SPOUSE_CAP = 1722400, SPOUSE_DAYS = 20;          // 배우자 출산휴가 20일 상한
var FLOOR = 70 * MAN;                                // 육아휴직 급여 하한
var SIX_SIX = [250, 250, 300, 350, 400, 450];        // 6+6 특례 월별 상한(만원)

// 출산전후휴가: 앞 first일은 통상임금 전액(우선지원은 보험+사업주 차액, 대규모는 사업주), 나머지는 보험 상한까지만
function maternity(wage, type, priority) {
  var t = MATERNITY[type], d = wage / 30, capD = t.cap / t.days, rest = t.days - t.first;
  var ins = priority ? Math.min(d, capD) * t.days : Math.min(d, capD) * rest;
  var emp = priority ? Math.max(0, d - capD) * t.first : d * t.first;
  return { days: t.days, first: t.first, rest: rest, insurance: Math.floor(ins), employer: Math.floor(emp),
    total: Math.floor(ins) + Math.floor(emp), capped: d > capD, lastMonthly: Math.floor(Math.min(d, capD) * 30) };
}

// 배우자 출산휴가 20일 유급. 우선지원대상기업이면 보험이 상한까지 내고 사업주는 나머지
function spouse(wage, priority) {
  var total = Math.floor(wage / 209 * 8 * SPOUSE_DAYS), ins = priority ? Math.min(total, SPOUSE_CAP) : 0;
  return { days: SPOUSE_DAYS, total: total, insurance: ins, employer: total - ins };
}

// 육아휴직 월별 급여. mode: normal | sixsix(부모 모두, 출생 18개월 안) | single(한부모)
function parental(wage, months, mode, spouseMonths) {
  var n = mode === 'sixsix' ? Math.min(months, spouseMonths || 0, 6) : 0, list = [];
  for (var m = 1; m <= months; m++) {
    var rate, cap;
    if (m <= n) { rate = 1; cap = SIX_SIX[m - 1] * MAN; }
    else if (m <= 3) { rate = 1; cap = (mode === 'single' ? 300 : 250) * MAN; }
    else if (m <= 6) { rate = 1; cap = 200 * MAN; }
    else { rate = 0.8; cap = 160 * MAN; }
    list.push({ month: m, rate: rate, cap: cap, pay: Math.floor(Math.min(cap, Math.max(FLOOR, wage * rate))), special: m <= n });
  }
  return { months: list, special: n, total: list.reduce(function (s, x) { return s + x.pay; }, 0) };
}
if (typeof module !== 'undefined') module.exports = { maternity: maternity, spouse: spouse, parental: parental, MATERNITY: MATERNITY };

// 검증: node leave.js
if (typeof require !== 'undefined' && require.main === module) {
  var a = require('assert'), sum = function (p) { return p.total; };
  // 6+6 부모 모두 6개월, 고소득이면 1인 250+250+300+350+400+450 = 2,000만, 부부 4,000만(2024 안내 3,900만은 1개월 200만이던 옛 표)
  a.strictEqual(sum(parental(600 * MAN, 6, 'sixsix', 6)), 2000 * MAN);
  // 짧은 쪽 3개월 → 특례 250/250/300, 4~6개월은 일반 200
  a.deepStrictEqual(parental(600 * MAN, 6, 'sixsix', 3).months.map(function (x) { return x.pay / MAN; }), [250, 250, 300, 200, 200, 200]);
  // 일반 12개월 월 300만: 250×3 + 200×3 + 160×6 = 2,310만
  a.strictEqual(sum(parental(300 * MAN, 12, 'normal')), 2310 * MAN);
  // 월 180만: 1~6개월 180만, 7개월~ 144만
  a.deepStrictEqual(parental(180 * MAN, 8, 'normal').months.map(function (x) { return x.pay; }).slice(5), [1800000, 1440000, 1440000]);
  // 하한 70만: 월 80만 7개월째 64만 → 70만
  a.strictEqual(parental(80 * MAN, 7, 'normal').months[6].pay, 700000);
  // 한부모 첫 3개월 상한 300만
  a.strictEqual(parental(400 * MAN, 3, 'single').total, 900 * MAN);
  // 출산휴가 월 300만: 우선지원·대규모 모두 합계 825만(앞 60일 600만 + 뒤 30일 상한 225만), 보험 몫만 다름
  var p = maternity(300 * MAN, 'single', true), b = maternity(300 * MAN, 'single', false);
  a.deepStrictEqual([p.insurance, p.employer, p.total], [6750000, 1500000, 8250000]);
  a.deepStrictEqual([b.insurance, b.employer, b.total], [2250000, 6000000, 8250000]);
  // 월 200만(상한 아래): 3개월 전부 600만, 우선지원이면 전액 보험
  p = maternity(200 * MAN, 'single', true); a.deepStrictEqual([p.insurance, p.employer, p.total], [6000000, 0, 6000000]);
  // 상한: 90일 675만 / 미숙아 100일 750만 / 다태 120일 900만(고시 제2026-118호 금액 그대로, 하루 75,000원)
  a.strictEqual(maternity(1000 * MAN, 'single', true).insurance, 6750000);
  a.strictEqual(maternity(1000 * MAN, 'preterm', true).insurance, 7500000);
  a.strictEqual(maternity(1000 * MAN, 'multi', true).insurance, 9000000);
  // 다태 대규모: 앞 75일 사업주, 뒤 45일 보험(상한 일 75,000 × 45 = 337.5만)
  b = maternity(400 * MAN, 'multi', false); a.deepStrictEqual([b.employer, b.insurance], [10000000, 3375000]);
  // 배우자 출산휴가 상한 1,722,400 = 하루 86,120원(225만 ÷ 209 × 8, 10원 미만 버림) × 20일 (고시 Ⅱ·Ⅲ 금액 구조 확인)
  a.strictEqual(Math.floor(2250000 / 209 * 8 / 10) * 10 * 20, 1722400);
  var s = spouse(400 * MAN, true); a.deepStrictEqual([s.insurance, s.employer], [1722400, s.total - 1722400]);
  a.strictEqual(spouse(400 * MAN, false).insurance, 0);
  // 본문 표: 1년 합계 200만 2,160만 / 250만 2,310만 / 180만 1,944만
  a.deepStrictEqual([200, 250, 180].map(function (w) { return parental(w * MAN, 12, 'normal').total / MAN; }), [2160, 2310, 1944]);
  // 본문 예시: 아빠 3개월이면 엄마도 3개월째까지만 특례
  a.strictEqual(parental(500 * MAN, 6, 'sixsix', 3).months[3].cap, 200 * MAN);
  // 공개 기본값(엄마·300만·중소·단태·일반 12개월) 총액 = 825만 + 2,310만
  a.strictEqual(maternity(300 * MAN, 'single', true).total + parental(300 * MAN, 12, 'normal').total, 31350000);
  console.log('ok 출산·육아휴직 급여 검증 통과');
}
