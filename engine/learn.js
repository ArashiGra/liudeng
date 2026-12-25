const factors = ['who', 'slot', 'broth'];
const dayMs = 86_400_000;
const defaultPrior = { a: 1.5, b: 2.5 };

export function createRng(seed = 0) {
  let state = 2166136261;
  const key = typeof seed + ':' + String(seed);
  for (let index = 0; index < key.length; index += 1) {
    state = Math.imul(state ^ key.charCodeAt(index), 16777619);
  }

  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 2 ** 32;
  };
}

function parseNight(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new RangeError('營業日必須是 YYYY-MM-DD');
  }
  const date = new Date(value + 'T00:00:00.000Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new RangeError('無效的營業日 ' + value);
  }
  return date.getTime() / dayMs;
}

function candidateKey(candidate) {
  for (const factor of factors) {
    if (typeof candidate[factor] !== 'string' || candidate[factor].trim() === '') {
      throw new TypeError(factor + ' 必須是非空字串');
    }
  }
  return JSON.stringify(factors.map((factor) => candidate[factor]));
}

function validateLamp(row) {
  if (
    !Number.isSafeInteger(row.places) || row.places < 0 ||
    !Number.isSafeInteger(row.claimed) || row.claimed < 0 ||
    !Number.isSafeInteger(row.arrived) || row.arrived < 0 ||
    row.arrived > row.places || row.arrived > row.claimed ||
    !Number.isFinite(row.idleMin) || row.idleMin < 0
  ) {
    throw new RangeError('燈的名額、領籤、到店或空等分鐘不一致');
  }
}

function updateStats(map, key, row, weight, prior, countSim) {
  let stats = map.get(key);
  if (!stats) {
    stats = { ...prior, n: 0, idleTotal: 0, weight: 0 };
    map.set(key, stats);
  }
  stats.a += row.arrived * weight;
  stats.b += (row.places - row.arrived) * weight;
  stats.n += Number(countSim || row.source === 'real');
  stats.idleTotal += row.idleMin * weight;
  stats.weight += weight;
}

function finishStats(map) {
  return new Map(Array.from(map, ([key, stats]) => [
    key,
    {
      a: stats.a,
      b: stats.b,
      n: stats.n,
      idle: stats.weight > 0 ? stats.idleTotal / stats.weight : null,
    },
  ]));
}

// 每個可接名額是一個結果，到店為成功。n 以實際點燈筆數計，空等以同一衰減權重計每盞平均。
// 有實際可用資料就使用實際資料。只有模擬資料時可演練排序，第一手次數維持零；
// 展示夜用 countSim 看「累積五週後的樣子」，畫面必須同時標示為模擬。
export function buildModel(history, { today, halfLifeNights = 45, prior = defaultPrior, countSim = false } = {}) {
  const todayNumber = parseNight(today);
  if (
    !Number.isFinite(halfLifeNights) || halfLifeNights <= 0 ||
    !Number.isFinite(prior?.a) || prior.a <= 0 ||
    !Number.isFinite(prior?.b) || prior.b <= 0
  ) {
    throw new RangeError('半衰期與 Beta 先驗的兩個參數必須是正數');
  }

  const base = { a: prior.a, b: prior.b, n: 0, idle: null };
  const eligible = [];
  for (const row of history) {
    if (row.control) continue;
    const age = todayNumber - parseNight(row.night);
    if (age < 0) continue;
    validateLamp(row);
    if (row.places === 0) continue;
    if (row.source !== 'real' && row.source !== 'sim') {
      throw new TypeError('燈的資料來源必須是 real 或 sim');
    }
    eligible.push({ row, age, key: candidateKey(row) });
  }

  const source = eligible.some(({ row }) => row.source === 'real') ? 'real' : 'sim';
  const byFactor = Object.fromEntries(factors.map((factor) => [factor, new Map()]));
  const byCandidate = new Map();
  for (const { row, age, key } of eligible) {
    if (row.source !== source) continue;
    const weight = 2 ** (-age / halfLifeNights);
    for (const factor of factors) {
      updateStats(byFactor[factor], row[factor], row, weight, prior, countSim);
    }
    updateStats(byCandidate, key, row, weight, prior, countSim);
  }

  return {
    prior: base,
    factors: Object.fromEntries(factors.map((factor) => [factor, finishStats(byFactor[factor])])),
    candidates: finishStats(byCandidate),
  };
}

const lanczos = [
  676.5203681218851, -1259.1392167224028, 771.3234287776531,
  -176.6150291621406, 12.507343278686905, -0.13857109526572012,
  9.984369578019572e-6, 1.5056327351493116e-7,
];

function logGamma(value) {
  if (value < 0.5) {
    return Math.log(Math.PI) - Math.log(Math.sin(Math.PI * value)) - logGamma(1 - value);
  }
  const z = value - 1;
  let sum = 0.9999999999998099;
  for (let index = 0; index < lanczos.length; index += 1) {
    sum += lanczos[index] / (z + index + 1);
  }
  const t = z + lanczos.length - 0.5;
  return Math.log(2 * Math.PI) / 2 + (z + 0.5) * Math.log(t) - t + Math.log(sum);
}

function awayFromZero(value) {
  const minimum = 1e-30;
  return Math.abs(value) < minimum ? (value < 0 ? -minimum : minimum) : value;
}

// 以連分數計算不完全 Beta 函數，用對稱式避開尾端相減造成的精度流失。
function betaFraction(a, b, x) {
  const sum = a + b;
  let c = 1;
  let d = 1 / awayFromZero(1 - sum * x / (a + 1));
  let fraction = d;
  for (let step = 1; step <= 200; step += 1) {
    const twice = 2 * step;
    const even = step * (b - step) * x / ((a + twice - 1) * (a + twice));
    d = 1 / awayFromZero(1 + even * d);
    c = awayFromZero(1 + even / c);
    fraction *= d * c;

    const odd = -(a + step) * (sum + step) * x / ((a + twice) * (a + twice + 1));
    d = 1 / awayFromZero(1 + odd * d);
    c = awayFromZero(1 + odd / c);
    const change = d * c;
    fraction *= change;
    if (Math.abs(change - 1) < 3e-12) break;
  }
  return fraction;
}

function betaCdf(x, { a, b, logBeta }) {
  const scale = Math.exp(a * Math.log(x) + b * Math.log1p(-x) - logBeta);
  const probability = x < (a + 1) / (a + b + 2)
    ? scale * betaFraction(a, b, x) / a
    : 1 - scale * betaFraction(b, a, 1 - x) / b;
  return Math.max(0, Math.min(1, probability));
}

function quantile(probability, components) {
  if (probability === 0 || probability === 1) return probability;
  let left = 0;
  let right = 1;
  for (let step = 0; step < 44; step += 1) {
    const middle = (left + right) / 2;
    const cdf = components.reduce((sum, stats) => sum + betaCdf(middle, stats), 0) / components.length;
    if (cdf < probability) left = middle;
    else right = middle;
  }
  return (left + right) / 2;
}

// 三個因子共用歷史，因此用等權混合保留不確定性。low、high 是中央 90% 的區間。
// n 是該組合真正試過的次數。空等優先採用同組合資料，其次才用各因子的平均。
export function score(candidate, model, rng) {
  const exact = model.candidates.get(candidateKey(candidate));
  const marginal = factors.map((factor) => model.factors[factor].get(candidate[factor]) ?? model.prior);
  const components = marginal.map(({ a, b }) => ({
    a,
    b,
    logBeta: logGamma(a) + logGamma(b) - logGamma(a + b),
  }));
  const idles = marginal.map((stats) => stats.idle).filter((idle) => idle !== null);
  const mean = components.reduce((sum, { a, b }) => sum + a / (a + b), 0) / components.length;
  const draw = rng();
  if (!Number.isFinite(draw) || draw < 0 || draw > 1) {
    throw new RangeError('亂數必須介於 0 與 1 之間');
  }

  return {
    mean,
    sample: quantile(draw, components),
    low: quantile(0.05, components),
    high: quantile(0.95, components),
    n: exact?.n ?? 0,
    idle: exact?.idle ?? (idles.length ? idles.reduce((sum, idle) => sum + idle, 0) / idles.length : null),
  };
}

// max 限制本次建議數量。現場同時亮幾盞由點燈流程控制。
export function pick({ candidates, model, rng, max = 3, explore = 1 }) {
  if (!Number.isSafeInteger(max) || max < 0 || !Number.isSafeInteger(explore) || explore < 0) {
    throw new RangeError('建議數量與試探數量必須是非負整數');
  }
  if (max === 0) return [];
  const scored = candidates.map((candidate) => ({
    candidate,
    result: score(candidate, model, rng),
    evidence: factors.reduce((sum, factor) => sum + (model.factors[factor].get(candidate[factor])?.n ?? 0), 0),
    pair: JSON.stringify([candidate.who, candidate.slot]),
  }));

  const selected = [];
  const used = new Set();

  function take(ranked, target, kind) {
    for (const { candidate, result, pair } of ranked) {
      if (selected.length >= target) break;
      if (used.has(pair)) continue;
      used.add(pair);
      selected.push({ ...candidate, ...result, kind });
    }
  }

  const bySample = (left, right) => right.result.sample - left.result.sample;
  if (explore > 0) {
    take(scored.slice().sort((left, right) => (
      left.result.n - right.result.n || left.evidence - right.evidence || bySample(left, right)
    )), Math.min(max, explore), '試探');
  }
  take(scored.sort(bySample), max, '把握');
  return selected;
}

export function confidence(n, low, high) {
  const width = high - low;
  if (n >= 20 && width <= 0.25) {
    return { label: '滿確定', sentence: '這個組合已試過好幾次，可以優先排，今晚的來客還是會波動。' };
  }
  if (n >= 5 && width <= 0.55) {
    return { label: '有點數', sentence: '這個組合有幾次留燈紀錄可參考，可以再排幾晚確認。' };
  }
  return { label: '還在猜', sentence: '目前只能當成試點，還看不準這樣留燈會有幾組到店。' };
}

export function controlSlot({ weekKey, slots, seed = 0 }) {
  const ordered = Array.from(new Set(slots)).sort();
  if (!ordered.length) return null;
  const rng = createRng(JSON.stringify([typeof seed, String(seed), weekKey]));
  return ordered[Math.floor(rng() * ordered.length)];
}

// 同一晚同一時段的全店組數只計一次。互相衝突的紀錄排除，模擬資料也不計入。
export function lift(history) {
  const windows = new Map();
  for (const row of history) {
    if (row.source !== 'real') continue;
    if (row.groups !== null && (!Number.isSafeInteger(row.groups) || row.groups < 0)) {
      throw new RangeError('全店組數必須是非負整數或 null');
    }
    const key = JSON.stringify([row.night, row.slot]);
    const previous = windows.get(key);
    if (!previous) {
      windows.set(key, { groups: row.groups, control: row.control, conflict: false });
      continue;
    }
    const differentGroups = previous.groups !== null && row.groups !== null && previous.groups !== row.groups;
    if (previous.control !== row.control || differentGroups) previous.conflict = true;
    previous.groups ??= row.groups;
  }

  const count = { lit: 0, control: 0 };
  const total = { lit: 0, control: 0 };
  for (const window of windows.values()) {
    if (window.conflict || window.groups === null) continue;
    const type = window.control ? 'control' : 'lit';
    count[type] += 1;
    total[type] += window.groups;
  }

  const enough = count.lit >= 8 && count.control >= 4;
  const litMean = count.lit ? total.lit / count.lit : null;
  const controlMean = count.control ? total.control / count.control : null;
  const delta = enough ? litMean - controlMean : null;
  const counts = '有燈 ' + count.lit + ' 個時段、對照 ' + count.control + ' 個時段';
  const sentence = enough
    ? counts + '，每時段平均分別為 ' + litMean.toFixed(1) + ' 與 ' + controlMean.toFixed(1) +
      ' 組。這是觀察到的差異，增減原因還要看兩組時段是否可比。'
    : counts + '，至少要有 8 個有燈時段和 4 個對照時段，目前還不能比。';
  return { enough, litN: count.lit, controlN: count.control, litMean, controlMean, delta, sentence };
}
