// 店家事實。每一筆都標明來源與性質,畫面與文件共用這一份。
// kind: fact=公開資料或訪談  infer=推論  sim=模擬  ask=要請老闆確認

export const T = (h, m = 0) => (h < 12 ? h + 24 : h) * 60 + m; // 01:00 → 1500,跨午夜不會排錯
export const fmt = (t) => {
  const x = ((Math.round(t) % 1440) + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
};
export const toMin = (hhmm) => {
  if (!hhmm) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return T(h, m);
};

export const SHOP = {
  name: '川魚堂',
  kind: '藥膳火鍋',
  open: T(17),
  close: T(1),
  lastArrive: T(0, 15), // ask:最晚到店時間，目前先假設打烊前 45 分鐘
  closedWeekday: 3,
  priceFrom: 280,
  splitExtra: 30,
  bar: 4,
  tableSeats: 4,
  tables: 2,
  address: '新北市中和區自立路58巷2號',
  phone: '0916-449-305',
};

export const BROTHS = {
  herbal: { name: '養生藥膳', short: '藥膳', taste: '藥香溫潤，紅棗的甜在後面', spicy: 0, herb: 2 },
  mongol: { name: '大漢蒙古', short: '蒙古', taste: '奶白色，順口，藥味最淡', spicy: 0, herb: 1 },
  spicy: { name: '天香麻辣', short: '麻辣', taste: '不加牛油，花椒香，可調辣度', spicy: 2, herb: 1 },
};

// 最後 300 公尺。來源:窩客島 2023/12 食記,上線前要請老闆走一次。
export const ROUTE = [
  '秀朗橋站 2 號出口出來，直走',
  '第一個紅綠燈右轉',
  '看到 7-ELEVEN 指示牌，走進旁邊那條巷子',
  '直走，左手邊亮著燈的就是',
];

export const SLOTS = {
  dusk: { name: '剛開店', from: T(17), to: T(18, 30) },
  dinner: { name: '晚餐', from: T(18, 30), to: T(20, 30) },
  late: { name: '下班後', from: T(20, 30), to: T(22, 15) },
  last: { name: '末班車前', from: T(22, 15), to: T(23, 40) },
  deep: { name: '深夜', from: T(23, 40), to: T(0, 15) },
};

// 替誰留燈。sign 是門口燈牌的大字(兩行、每行最多 5 字),sub 是小字。
export const WHO = {
  offwork: { name: '剛下班的一個人', seat: 'bar', party: 1, sign: ['下班了', '坐吧台'], sub: '一個人一鍋，不用等誰' },
  lasttrain: { name: '趕末班車之前的人', seat: 'bar', party: 1, sign: ['末班車前', '喝碗湯'], sub: '走到秀朗橋站約 4 分鐘' },
  nightshift: { name: '晚班剛交班的人', seat: 'bar', party: 1, sign: ['燈還亮著', '到一點'], sub: '深夜也是現煮的湯' },
  pair: { name: '想好好講話的兩個人', seat: 'bar', party: 2, sign: ['兩個人', '一鍋鴛鴦'], sub: '兩種湯各半，加 30 元' },
  elders: { name: '帶爸媽出來吃的人', seat: 'table', party: 4, sign: ['帶爸媽', '來喝湯'], sub: '先坐下，人到齊再煮' },
  dog: { name: '遛狗路過的人', seat: 'bar', party: 1, sign: ['狗也可以', '進來坐'], sub: '寵物友善，請繫好牽繩' },
  souponly: { name: '只想喝口好湯的人', seat: 'bar', party: 1, sign: ['先喝湯', '再說'], sub: '湯是自己熬的，可以喝完' },
};

// 可以點的燈:誰 × 時段 × 湯。只列說得通的組合,讓小樣本學得動。
export const CANDIDATES = [
  ['offwork', 'late', 'mongol'], ['offwork', 'late', 'herbal'], ['offwork', 'last', 'spicy'],
  ['lasttrain', 'last', 'mongol'], ['lasttrain', 'last', 'herbal'],
  ['nightshift', 'deep', 'herbal'], ['nightshift', 'deep', 'spicy'],
  ['pair', 'dinner', 'spicy'], ['pair', 'late', 'herbal'], ['pair', 'last', 'spicy'],
  ['elders', 'dusk', 'herbal'], ['elders', 'dinner', 'mongol'],
  ['dog', 'late', 'herbal'], ['dog', 'dusk', 'mongol'],
  ['souponly', 'dusk', 'herbal'], ['souponly', 'last', 'herbal'],
].map(([who, slot, broth]) => ({ who, slot, broth }));

// 到店暗號:廚房裡本來就有的東西,好念、好記、不會撞名。
export const CODES = ['紅棗', '枸杞', '花椒', '當歸', '甘草', '老薑', '青蔥', '陳皮', '桂皮', '八角', '蛤蜊', '芋頭', '豆皮', '金針', '木耳', '白醋', '蒜末', '玉米'];

export const SOURCES = [
  { text: '老闆最想要的是「讓客人進來」，社群自己經營', from: '老闆訪談' },
  { text: '營業 17:00–01:00，週三公休；湯底每日限量', from: '老闆訪談' },
  { text: '全店約 12 席：兩張 4 人桌，加上吧台', from: 'aova 食記', url: 'https://aova.tw/riverfishsugar/' },
  { text: '有人路過幾次，覺得店小又暗，看不出在賣什麼；門口黑板還留著過期活動', from: '林小草食記 2020', url: 'https://infuture.pixnet.net/blog/posts/1033273824-%E4%B8%AD%E5%92%8C%E5%B7%9D%E9%AD%9A%E5%A0%82' },
  { text: '只有紅布條，騎車一不注意就錯過', from: '窩客島/小珊珊 2023', url: 'https://www.walkerland.com.tw/article/view/367221' },
  { text: '照 Google 地圖走，容易走進另一條巷子', from: '窩客島 2023', url: 'https://www.walkerland.com.tw/article/view/377957' },
  { text: '網路上的打烊時間有 01:00 與 02:00 兩種說法', from: 'aova', url: 'https://aova.tw/riverfishsugar/' },
  { text: '秀朗橋站末班車 00:04（往新北產業園區）、00:27（往大坪林）', from: 'TDX 時刻彙整', url: 'https://www.opendata.vip/metro/departure/%E7%A7%80%E6%9C%97%E6%A9%8B' },
  { text: '同路的令和涮涮鍋 22:00 打烊；鍋神自立總店營業到深夜，各站寫 00:00 或 02:00', from: 'AutoReserve、WISELY', url: 'https://autoreserve.com/zh-tw/restaurants/bH6Lc3WmXdRTKs3N5Rod' },
  { text: '老闆當年因為店小，不打算大量宣傳；湯可以免費加兩次', from: '林小草食記 2020', url: 'https://infuture.pixnet.net/blog/posts/1033273824-%E4%B8%AD%E5%92%8C%E5%B7%9D%E9%AD%9A%E5%A0%82' },
];
