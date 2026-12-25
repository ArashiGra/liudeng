const rules = [
  {
    level: 'block',
    words: ['補氣血', '补气血', '補氣養血', '补气养血', '養血補氣', '補血', '补血', '益氣', '益气', '補氣', '补气'],
    why: '將食品描述成有補氣或補血的作用。',
    suggest: '湯頭醇厚',
  },
  {
    level: 'block',
    words: ['強身健體', '强身健体', '強身', '强身', '健體', '健体', '增強免疫力', '增强免疫力', '提升免疫力', '提高免疫力', '調節免疫', '调节免疫', '抗發炎', '抗发炎', '消炎'],
    why: '宣稱能改善體能、免疫或發炎。',
    suggest: '香料層次豐富',
  },
  {
    level: 'block',
    words: ['驅寒', '驱寒', '祛寒', '袪寒', '去寒', '散寒', '祛濕', '袪濕', '祛溼', '袪溼', '祛湿', '去濕', '去溼', '去湿', '除濕氣', '除溼氣'],
    why: '將一般飲食描述成可驅寒或去除體內濕氣。',
    suggest: '熱熱上桌',
  },
  {
    level: 'block',
    words: ['改善睡眠品質', '改善睡眠质量', '改善睡眠', '促進睡眠', '促进睡眠', '幫助入睡', '帮助入睡', '治失眠', '助眠', '安神'],
    why: '宣稱能介入睡眠或處理失眠。',
    suggest: '湯頭清香順口',
  },
  {
    level: 'block',
    words: ['顧筋骨', '顾筋骨', '護筋骨', '护筋骨', '強筋健骨', '强筋健骨', '舒筋活絡', '舒筋活络', '活血化瘀', '促進血液循環', '促进血液循环', '舒緩關節痛', '舒缓关节痛', '止痛'],
    why: '宣稱對筋骨、血液循環或疼痛有作用。',
    suggest: '慢熬湯底香氣濃郁',
  },
  {
    level: 'block',
    words: ['預防感冒', '预防感冒', '治療感冒', '治疗感冒', '治好感冒', '治感冒', '抗感冒', '治百病', '包治', '止咳', '退燒', '退烧', '治療', '治疗', '治癒', '治愈'],
    why: '宣稱可預防、處理或治癒疾病與症狀。',
    suggest: '自熬湯底',
  },
  {
    level: 'block',
    words: ['清熱降火', '清热降火', '降火氣', '降火气', '降火', '退火氣', '退火气', '退火', '降三高', '降血壓', '降血压', '降血糖', '調理體質', '调理体质', '排毒', '解毒', '清血', '消水腫', '消水肿', '燃脂'],
    why: '宣稱能改變身體狀態或排出體內物質。',
    suggest: '湯頭鮮甜爽口',
  },
  {
    level: 'block',
    words: ['保證有效', '保证有效', '保證好轉', '保证好转', '百分之百有效', '百分百有效', '100%有效', '100%見效', '100%见效', '立即見效', '立即见效', '喝了就有效', '神效', '萬靈丹', '万灵丹', '療效', '疗效'],
    why: '對成效作絕對保證或誇大描述。',
    suggest: '湯頭甘醇',
  },
  {
    level: 'block', // 審查補充:高雄市衛生局 113 年裁罰案例就包含「補腎養血」
    words: ['補腎', '补肾', '養血', '养血', '壯陽', '壮阳', '養肝', '保肝', '護肝', '養胃', '暖胃', '健胃', '整腸', '減肥', '瘦身', '美白', '抗老', '養顏', '美容', '抗氧化', '不上火', '溫補', '顧胃', '顧氣管', '補元氣', '恢復元氣'],
    why: '宣稱對臟器、體態或外貌有作用。',
    suggest: '湯頭溫潤',
  },
  {
    level: 'warn',
    words: ['滋補', '滋补', '進補', '进补', '食補', '食补'],
    why: '用在宣傳上可能使人聯想到身體功效，建議改寫成口味。',
    suggest: '湯底帶草本香氣',
  },
];

const significant = /[\p{L}\p{N}]/u;
const invisible = /\p{Default_Ignorable_Code_Point}/u;

function normalizeWithOffsets(text) {
  let normalized = '';
  let offset = 0;
  const starts = [];
  const ends = [];
  for (const original of text) {
    const end = offset + original.length;
    for (const letter of original.normalize('NFKC').toLowerCase()) {
      if (!significant.test(letter) || invisible.test(letter)) continue;
      normalized += letter;
      for (let index = 0; index < letter.length; index += 1) {
        starts.push(offset);
        ends.push(end);
      }
    }
    offset = end;
  }
  return { normalized, starts, ends };
}

const phrases = rules.flatMap(({ words, ...rule }) => words.map((word) => ({
  ...rule,
  word,
  needle: normalizeWithOffsets(word).normalized,
})));

function findHits(text) {
  const { normalized, starts, ends } = normalizeWithOffsets(text);
  const matches = [];
  for (const { needle, ...rule } of phrases) {
    let at = normalized.indexOf(needle);
    while (at !== -1) {
      matches.push({ ...rule, start: starts[at], end: ends[at + needle.length - 1] });
      at = normalized.indexOf(needle, at + 1);
    }
  }
  matches.sort((left, right) => left.start - right.start || right.end - left.end);

  const hits = [];
  for (const match of matches) {
    const covered = hits.some((hit) => hit.start <= match.start && hit.end >= match.end &&
      (hit.level === 'block' || hit.level === match.level));
    if (!covered) hits.push(match);
  }
  return hits;
}

function replaceHits(text, hits) {
  let fixed = '';
  let cursor = 0;
  let previous = null; // 相鄰命中換成同一句時只留一次
  for (let index = 0; index < hits.length; index += 1) {
    const { start, suggest } = hits[index];
    let end = hits[index].end;
    while (index + 1 < hits.length && hits[index + 1].start < end) {
      index += 1;
      end = Math.max(end, hits[index].end);
    }
    const gap = text.slice(cursor, start);
    fixed += gap + (previous === suggest && gap.trim() === '' ? '' : suggest);
    previous = suggest;
    cursor = end;
  }
  return fixed + text.slice(cursor);
}

// 起訖是原文的 UTF-16 索引，可直接傳給 slice。結尾索引不包含在命中範圍內。
// 這份詞庫用於文案初篩；warn 也提供改寫，方便送出前再次檢查。
export function checkCopy(text) {
  if (typeof text !== 'string') throw new TypeError('文案必須是字串');
  const found = findHits(text);
  const level = found.some((hit) => hit.level === 'block') ? 'block' : found.length ? 'warn' : 'pass';
  let fixed = text;
  let pending = found;
  for (let attempt = 0; pending.length && attempt < 3; attempt += 1) {
    fixed = replaceHits(fixed, pending);
    pending = findHits(fixed);
  }
  if (pending.length) fixed = '自熬湯底，熱熱上桌。';
  return {
    ok: level === 'pass',
    level,
    hits: found.map(({ level: _level, word, start, end, why, suggest }) => ({
      word, start, end, why, suggest,
    })),
    fixed,
  };
}
