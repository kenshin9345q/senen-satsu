// 千円札の一生：生成の仕組み（Nodeとブラウザの両方で使う）
// 設計書 05_v2 の初期値を、試作で調整したもの
const NOW = new Date(2026, 9, 16).getTime() / 86400000; // 2026-10-16 を日数で
const DAY = 1, YEAR = 365.25;

// ---- 乱数（同じ種なら同じ一生） ----
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rnd = Math.random;
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const normal = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
const lognorm = (median, sigma) => median * Math.exp(sigma * normal());
function wpick(items, w) {
  const tot = items.reduce((s, x) => s + w(x), 0);
  let r = rnd() * tot;
  for (const x of items) { r -= w(x); if (r <= 0) return x; }
  return items[items.length - 1];
}

// ---- 初期値（設計書 2-2, 2-5） ----
const P = {
  wallet: { median: 3, sigma: 1.4 },          // 財布：中央値3日、5%が1か月超
  register: { median: 0.25, sigma: 0.5 },     // レジ：中央値6時間
  bank: { median: 3, sigma: 0.6 },
  box: { median: 3, sigma: 0.6 },             // 機械・賽銭箱
  sleep: { median: 16 * YEAR, sigma: 0.8 },   // 眠り：中央値16年（3〜50年）
  walletNext: { register: 0.70, hand: 0.15, machine: 0.07, offering: 0.02 },
  sleepPerYear: 0.35,                         // 流通1年あたり35%（試作で調整）
  holdersPerYear: 80,
  special: 0.0008,                            // まれな最期（財布から移るたび。1枚の一生で合計1割前後になる値）
  registerToWallet: 0.6,
  bankToBoj: 0.3,
  wear: { handover: 0.5, machine: 0.5, perYearCirc: 2, perYearSleep: 0.1, limit: 70 },
  storyP: 0.09, storyMax: 10, forceGap: 20,   // 目標：物語数の中央値8〜10、最も出る種が札の50%以下（2026-10-17調整）
};
const pSleepPerStay = P.sleepPerYear / P.holdersPerYear;

// ---- 種（外から渡す。Nodeは seeds/*.json、ブラウザは seeds.js から） ----
let SEEDS = [];
function setSeeds(arr) { SEEDS = arr; }

// ---- 時代の差し込み（試作用の仮の表。本番は統計で作る） ----
const ERA = {
  '最初に買う物': y => y < 1980 ? 'ちゃぶ台' : y < 2000 ? 'カラーボックス' : '電子レンジ',
  '子どもの人気の物': y => y < 1985 ? 'メンコ' : y < 2000 ? 'ミニ四駆' : 'カード',
  '駄菓子': y => y < 1985 ? 'ラムネ' : 'グミ',
  '筆記具': y => y < 1975 ? '筆' : '筆ペン',
  '飲み物': y => y < 1985 ? '牛乳' : 'お茶',
  'お菓子': y => y < 1985 ? 'カステラ' : y < 2005 ? 'プリン' : 'ゼリー',
};
// 名前（試作用の仮の一覧。本番は年代別の名前の流行から）
const NAMES = {
  男: [[1965, ['茂', '浩', '誠', '和夫']], [1985, ['大輔', '健太', '翔', '拓也']], [2005, ['蓮', '大翔', '湊', '悠真']]],
  女: [[1965, ['恵子', '洋子', '裕子', '久美子']], [1985, ['愛', '美穂', '彩', '麻衣']], [2005, ['陽菜', '結衣', '葵', '凛']]],
};
function nameFor(sex, y, age) {
  const born = y - age;
  const list = NAMES[sex].filter(([from]) => born >= from - 20).pop() || NAMES[sex][0];
  return pick(list[1]);
}

// ---- 文章の道具 ----
function kan(n) {
  const d = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  if (n < 10) return d[n] || '〇';
  if (n < 100) return (n >= 20 ? d[Math.floor(n / 10)] : '') + '十' + d[n % 10];
  return String(n);
}
function dur(days, kanji = false) {
  const k = kanji ? kan : String;
  const m = days * 1440;
  if (m < 60) return k(Math.max(1, Math.round(m / 5) * 5)) + '分';
  if (days < 1) return k(Math.round(days * 24)) + '時間';
  if (days < 31) return k(Math.round(days)) + '日';
  if (days < YEAR) return k(Math.round(days / 30.4)) + 'か月';
  return k(Math.floor(days / YEAR)) + '年';
}
const toDate = (t) => new Date(t * 86400000);
const yearOf = (t) => toDate(t).getFullYear();
const monthOf = (t) => toDate(t).getMonth() + 1;
// 日付の見出し：「1983年4月9日（土）〜8月20日（土）」。1日未満なら終わりの日付は付けない
const WD = '日月火水木金土';
function dateStr(t, withYear = true) {
  const d = toDate(t);
  return `${withYear ? d.getFullYear() + '年' : ''}${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`;
}
function spanStr(at, stay) {
  const a = toDate(at), b = toDate(at + stay);
  if (stay < 1 || a.toDateString() === b.toDateString()) return dateStr(at);
  return `${dateStr(at)}〜${dateStr(at + stay, a.getFullYear() !== b.getFullYear())}`;
}
function seasonOk(seed, t) {
  const m = monthOf(t);
  if (Array.isArray(seed.months) && seed.months.length) return seed.months.includes(m);   // months は season より優先
  if (!seed.season || seed.season === 'any') return true;
  if (seed.season === 'new_year') return m === 1;
  if (seed.season === 'winter') return m === 12 || m <= 2;
  if (seed.season === 'autumn') return m >= 9 && m <= 11;
  return true;
}
function parseStay(s) {
  const n = parseFloat(s), u = s.replace(/[0-9.]/g, '');
  return n * ({ m: 1 / 1440, h: 1 / 24, d: 1 }[u]);
}

// ---- 持ち主の年齢（試作用の仮の分布。本番はその年の人口構成） ----
function holderAge() {
  const r = rnd();
  if (r < 0.13) return ri(5, 14);
  if (r < 0.73) return ri(15, 64);
  return ri(65, 92);
}

// ---- 種を選ぶ ----
const DESIGN_CHANGES = [1984, 2004, 2024];   // 札の図柄の切り替え年（架空）
const isHeavy = (s) => !!s && ((s.emotion || []).some(e => e === 'tears' || e === 'bitter') || (s.heaviness || 0) >= 1);
// days: "weekday" ／ "weekend" ／ 曜日の配列（["fri"]、["sat","sun"] など）
const WD_KEY = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
function dayOk(seed, t) {
  const d = seed.days;
  if (!d || (Array.isArray(d) && !d.length)) return true;
  const wd = toDate(t).getDay();
  if (Array.isArray(d)) return d.some(k => String(k).toLowerCase().slice(0, 3) === WD_KEY[wd]);
  const weekend = wd === 0 || wd === 6;
  return d === 'weekend' ? weekend : d === 'weekday' ? !weekend : true;
}
// 種の年の範囲（文章の from〜to の端から端まで）。狭いほど出やすくする補正に使う
function yearSpan(seed) {
  const fs = seed.texts.map(x => x.from).filter(Number.isFinite), ts = seed.texts.map(x => x.to).filter(Number.isFinite);
  if (!fs.length || !ts.length) return 60;
  return Math.max(...ts) - Math.min(...fs) + 1;
}
const narrowBoost = (seed) => yearSpan(seed) > 30 ? 1 : Math.max(1, Math.min(3, 60 / yearSpan(seed)));   // 補正は30年以下の狭い種だけ
function designOk(seed, printedY, y) {
  if (!seed.design_changed) return true;
  return DESIGN_CHANGES.some(c => printedY < c && c <= y);
}
// 文章ごとの条件：年の範囲・入口・月（texts[].months）・曜日（texts[].days）
function textOk(x, t, entry) {
  const y = yearOf(t);
  if (y < x.from || y > x.to) return false;
  if (x.entry && x.entry !== entry) return false;
  if (Array.isArray(x.months) && x.months.length && !x.months.includes(monthOf(t))) return false;
  return dayOk(x, t);
}
// 1枚の札で汎用の種が物語になるのは最大この本数まで
const GENERIC_MAX = 2;
// opts.ignoreMotifs: 直近の物語とのモチーフ重なりを許す ／ opts.allowGenericOver: 汎用の上限を超えてよい
// opts.allowReuse: 使った汎用の種を再利用する。いずれも「必ず物語にする人」で候補が無いときだけ、この順に緩める
function chooseSeed(ctx, opts = {}) {
  const { entry, t, age, wear, billAge, used, lastSeed, heavyCount, requireId, wantExit, printedY, recentMotifs, genericCount = 0 } = ctx;
  const { allowReuse = false, ignoreMotifs = false, allowGenericOver = false } = opts;
  const y = yearOf(t);
  const cands = SEEDS.filter(s => {
    if (requireId) return s.id === requireId;
    if (s.requires) return false;
    if (used.has(s.id) && !(allowReuse && s.generic)) return false;
    if (s.generic && genericCount >= GENERIC_MAX && !allowGenericOver) return false;   // 同じ札の中で同じ種は使わない（汎用は、ほかに無いときだけ再利用）
    if (!(s.entry.includes(entry) || (s.entry.includes('wallet') && !['found', 'picked', 'stolen'].includes(entry)))) return false;
    if (age < s.age[0] || age > s.age[1]) return false;
    if (s.wear_min && wear < s.wear_min) return false;
    if (s.bill_age_min && billAge < s.bill_age_min) return false;
    if (!seasonOk(s, t)) return false;
    if (!dayOk(s, t)) return false;
    if (!designOk(s, printedY, y)) return false;
    if (!ignoreMotifs && recentMotifs && (s.motifs || []).some(m => recentMotifs.has(m))) return false;   // 直近2本とモチーフが重なる種は続けない
    if ((s.heaviness || 0) >= 2 && heavyCount >= 2) return false;
    if (wantExit && !s.exit.some(e => e.to === wantExit)) return false;
    if (!wantExit && s.exit.every(e => e.to === 'sleep')) return false;   // 眠りに入る種は、眠りのくじが出たときだけ
    return s.texts.some(x => textOk(x, t, entry));
  });
  if (!cands.length) {
    if (!ctx.must || requireId) return null;
    if (!ignoreMotifs) return chooseSeed(ctx, { ignoreMotifs: true });
    if (!allowGenericOver) return chooseSeed(ctx, { ignoreMotifs: true, allowGenericOver: true });
    if (!allowReuse) return chooseSeed(ctx, { ignoreMotifs: true, allowGenericOver: true, allowReuse: true });
    return null;
  }
  // 重みは登場率：条件に合っていても、この確率で落ちる（1より大きい値は1扱い）
  // 直前が泣きなら、泣きの種は外す（外すと候補が無いときだけ戻して、下の0.25倍で間引く）
  const lastTears = !requireId && !!lastSeed && (lastSeed.emotion || []).includes('tears');
  let pool = lastTears ? cands.filter(s => !(s.emotion || []).includes('tears')) : cands;
  if (!pool.length) pool = cands;
  let kept = requireId ? pool : pool.filter(s => rnd() < Math.min(1, s.weight ?? 1));
  if (!kept.length) {
    if (!ctx.must) return null;
    kept = pool;                                                  // 必ず物語にする人は、落とす前の候補に戻す
  }
  const lastHeavy = isHeavy(lastSeed);
  return wpick(kept, s => {
    let w = requireId ? 1 : narrowBoost(s);                       // 年の範囲が狭い種ほど出やすく（1〜3倍）
    if (s.generic) w *= 0.35;                                     // 本編の種を優先
    if (lastHeavy && isHeavy(s)) w *= 0.25;                       // 泣き・苦み・重さの連続を避ける
    else if (lastHeavy && (s.emotion.includes('laugh') || s.emotion.includes('warm'))) w *= 2;
    return w;
  });
}
function renderSeed(seed, entry, t, exitTo, stayDays, age = 30, sleepPlace = 'しまい込まれた場所') {
  const y = yearOf(t);
  const texts = seed.texts.filter(x => textOk(x, t, entry) && (!x.exit || x.exit === exitTo));
  const loose = seed.texts.filter(x => textOk(x, t, entry));   // 出口で絞れないときも、年・月・曜日は守る
  const tx = pick(texts.length ? texts : loose.length ? loose : seed.texts);
  lastTextSex = tx.sex || null;
  lastTextTitle = tx.title || null;
  return tx.body
    .replace(/\{STAY_SKIP\}/g, '――' + dur(stayDays * 0.8, true) + '。')
    .replace(/\{しまっていた場所\}/g, sleepPlace)
    .replace(/\{名:(男|女)\}/g, (_, sx) => nameFor(sx, y, age))
    .replace(/\{([^}]+)\}/g, (_, k) => (ERA[k] ? ERA[k](y) : k));
}

// ---- 持ち主の見出し（年齢・性別・職業） ----
let lastTextSex = null, lastTextTitle = null;
// 職業ごとの年齢の範囲（表に無い職業は 18〜70）
const JOB_AGE = {
  '未就学児': [0, 5], '小学生': [6, 12], '中学生': [12, 15], '高校生': [15, 18],
  '大学生': [18, 24], '専門学校生': [18, 22], '新社会人': [18, 25],
  '吹奏楽部': [12, 18], '受験生': [14, 19],
  '年金暮らし': [60, 200], '元教師': [58, 200], '元会社員': [58, 200], '施設で暮らしている': [70, 200],
};
const stripParen = (j) => j.replace(/[（(][^）)]*[）)]/g, '').trim();
function jobFitsAge(job, age) {
  const j = stripParen(job);
  const [a, b] = JOB_AGE[j] || (j.startsWith("元") ? [58, 100] : [18, 70]);   // 「元◯◯」は引退した人として58歳以上
  return age >= a && age <= b;
}
function jobFor(age) {
  let list;
  if (age <= 5) list = ['未就学児'];
  else if (age <= 12) list = ['小学生'];
  else if (age <= 15) list = ['中学生'];
  else if (age <= 18) list = ['高校生'];
  else if (age <= 22) list = ['大学生', '会社員', 'アルバイト', '専門学校生'];
  else if (age <= 64) list = ['会社員', '会社員', '自営業', 'パート', '公務員', '看護師', '運転手', '職人', '店員', '主婦・主夫'];
  else if (age <= 69) list = ['年金暮らし', '年金暮らし', '自営業', '農家'];
  else list = ['年金暮らし', '年金暮らし', '農家', '元会社員', '元教師', '自営業'];
  const ok = list.filter(j => jobFitsAge(j, age));
  return pick(ok.length ? ok : list);
}
function whoOf(seed, age) {
  const w = seed.who || {};
  if (w.label) return w.label;
  const sex = lastTextSex || w.sex || (rnd() < 0.5 ? '男' : '女');
  const cands = (Array.isArray(w.job) ? w.job : w.job ? [w.job] : []).filter(j => jobFitsAge(j, age));
  const base = cands.length ? pick(cands) : jobFor(age);   // 年齢に合う候補が無ければ、年齢から決める
  // 括弧書き（「会社員（最後の出勤日）」）は外す。状況は答え合わせの種の題で分かる
  const job = stripParen(base).replace('主婦・主夫', sex === '男' ? '主夫' : '主婦');
  return `${age}歳・${sex === '男' ? '男性' : '女性'}・${job}`;
}

// ---- 眠りの間の「覗き」（しまわれた札には見えない。音だけで書く） ----
// 汎用：どの年でも使える
const PEEKS = [
  '引き出しの向こうで、テレビの音がする。',
  '冬。誰かが咳をしている。',
  '子どもの笑い声が、廊下を走っていく。',
  '家の中が、急に静かになる。',
  '雨戸を閉める音。',
  '知らない声が、部屋の中のものを数えている。',
];
// 年代別：文字列はその年代ならいつでも、{ y: [から, まで], line } はその年だけ
const PEEKS_BY_ERA = {
  1960: [
    '外を、豆腐屋のラッパが通り過ぎる。',
    'ラジオの歌謡曲に合わせて、誰かが鼻歌をうたう。',
    '黒電話が、じりりと鳴る。ダイヤルを回す音。',
    '石油ストーブの上で、やかんが鳴っている。',
    '夕方、銭湯の桶を抱えて出ていく足音。',
    { y: [1969, 1969], line: '夏。人が月に降りた、とラジオが何度も言っている。' },
  ],
  1970: [
    '白黒テレビの、相撲の歓声。',
    'カセットテープを巻き戻す、きゅるきゅるという音。',
    'ナイター中継。負けたらしく、誰かがテレビを消す。',
    '石焼き芋の売り声が、遠くを通り過ぎる。',
    { y: [1970, 1971], line: '万博の話を、家の人が何度もしている。' },
    { y: [1973, 1974], line: 'トイレットペーパーが無い、と誰かが慌てている。' },
  ],
  1980: [
    'ラジカセから、知らないアイドルの歌。',
    '留守番電話の、ぴーという音。',
    '廊下の電話で、誰かが小声で長電話をしている。',
    'ビデオデッキが、テープを飲み込む音。',
    { y: [1983, 1989], line: 'ファミコンの電子音。「あと五分だけ」。' },
    { y: [1989, 1989], line: '一月。年号が変わる、とテレビが繰り返している。' },
  ],
  1990: [
    'ポケベルの短い電子音。',
    'CDラジカセから、同じ歌が何度も流れる。',
    '夜、テレビゲームの音楽が、同じところを何度も繰り返す。',
    { y: [1995, 1995], line: '一月の朝。大きな揺れの話を、テレビがずっとしている。' },
    { y: [1996, 1999], line: '電話線の向こうで、ぴーひょろろ、と機械が鳴く。' },
    { y: [1996, 1999], line: 'どこかで小さな卵の玩具が、ぴぴっと鳴いて世話をせがむ。' },
    { y: [1998, 1999], line: '「ノストラダムス」と、子どもが怖がっている。' },
  ],
  2000: [
    '折りたたみの携帯が、ぱちんと閉じる音。',
    '着メロが鳴る。誰も出ない。',
    'パソコンの起動音。それから、キーを叩く音がずっと。',
    { y: [2002, 2002], line: '六月の夜。家中がテレビに向かって叫んでいる。サッカーらしい。' },
    { y: [2004, 2009], line: '携帯ゲーム機の画面を、ペンがこつこつ叩いている。' },
    { y: [2008, 2009], line: 'テレビの中の誰かが、「地デジ」と何度も言っている。' },
  ],
  2010: [
    'スマホのシャッター音が、何度も続く。',
    '指で画面を叩く、小さな音ばかり。',
    'スマホの動画の笑い声が、布団の中から漏れてくる。',
    { y: [2011, 2011], line: '3月。長い揺れ。食器の落ちる音。' },
    { y: [2017, 2019], line: '子どもが、置物みたいな機械に明日の天気を聞いている。' },
    { y: [2019, 2019], line: '「新しい元号は」とテレビが言う。家中が黙って聞いている。' },
  ],
  2020: [
    { y: [2020, 2021], line: '昼間なのに、家中の人の声がする。' },
    { y: [2020, 2026], line: 'パソコンの向こうの会議の声。「ミュートになってますよ」。' },
    { y: [2020, 2022], line: '毎朝、体温計の電子音が鳴る。' },
    '玄関の外に、何かが置かれる音。チャイムは鳴らない。',
    '会計の電子音が、スマホから、ぴろりん、と鳴る。',
    '動画の中の誰かが、ずっと話している。',
  ],
};
function eraPeeks(y) {
  const list = PEEKS_BY_ERA[Math.min(2020, Math.max(1960, Math.floor(y / 10) * 10))] || [];
  return list.filter(p => typeof p === 'string' || (y >= p.y[0] && y <= p.y[1])).map(p => typeof p === 'string' ? p : p.line);
}
function pickPeek(y, usedLines) {
  const era = eraPeeks(y).filter(l => !usedLines.has(l));
  const gen = PEEKS.filter(l => !usedLines.has(l));
  const pool = era.length && (rnd() < 0.75 || !gen.length) ? era : gen;   // 年代の音を優先、ときどき汎用
  return pool.length ? pick(pool) : null;
}

// ---- 札の誕生 ----
function makeBill() {
  const y = ri(1965, 2024);
  const t = new Date(y, ri(0, 11), ri(1, 28)).getTime() / 86400000;
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const serial = pick([...L]) + pick([...L]) + '-' + String(ri(0, 999999)).padStart(6, '0');
  return { printed: t, serial, wear: 0 };
}

// ---- 1枚の一生を作る ----
function simulate(seedNum) {
  rnd = mulberry32(seedNum);
  const bill = makeBill();
  let t = bill.printed + lognorm(30, 0.8);   // 刷られて、金融機関を通って最初の人へ
  const out = [];                             // 物語・通過・眠りの記録
  let holders = 0, stories = 0, sinceStory = 0, sleptYears = 0;
  let passStart = t, passCount = 0;
  let loc = 'wallet', entry = 'atm';
  let lastSeed = null, heavy = 0, pendingRequire = null, genericCount = 0;
  const used = new Set();
  const recent = [];                          // 直近2本の物語の種（モチーフの重なりを避ける）
  const printedY = yearOf(bill.printed);
  let longest = { days: 0, label: '' };
  let end = null;

  const flushPass = () => {
    if (passCount > 0) out.push({ type: 'pass', days: t - passStart, n: passCount, at: t, wear: bill.wear });
    passCount = 0;
  };

  while (true) {
    if (t >= NOW) { end = { type: 'player', at: NOW }; break; }

    if (loc === 'wallet') {
      holders++;
      let age = holderAge();
      const billAge = (t - bill.printed) / YEAR;
      const mustStory = holders === 1 || pendingRequire || sinceStory >= P.forceGap || entry === 'found';
      // 通過のくじで次を決めておく
      let nextLoc = null;
      const r = rnd();
      if (entry === 'found' && billAge > 15 && rnd() < 0.5) nextLoc = 'sleep';   // 古い札を見つけた人は、半分は取っておく
      else if (r < pSleepPerStay) nextLoc = 'sleep';
      else if (r < pSleepPerStay + P.special) nextLoc = 'special';
      else nextLoc = wpick(Object.keys(P.walletNext), k => P.walletNext[k]);

      const recentMotifs = new Set(recent.flatMap(s => s.motifs || []));
      const ctxFor = (a, extra) => ({ entry, t, age: a, wear: bill.wear, billAge, used, lastSeed, heavyCount: heavy, printedY, recentMotifs, genericCount, ...extra });
      let seed = null;
      if (pendingRequire) {
        age = Math.max(age, 25);
        seed = chooseSeed(ctxFor(age, { requireId: pendingRequire }));
        pendingRequire = null;
      } else if (nextLoc === 'sleep' || mustStory || (stories < P.storyMax && rnd() < P.storyP)) {
        // 眠りに入る人は、眠りに入る種を優先して物語にする
        const wantExit = nextLoc === 'sleep' ? 'sleep' : null;
        seed = chooseSeed(ctxFor(age, { wantExit, must: mustStory }));
        if (!seed && mustStory && wantExit) {      // 眠りに入る種が無ければ、眠らずに物語にする
          seed = chooseSeed(ctxFor(age, { must: true }));
          if (seed) nextLoc = 'register';
        }
        // 最初の持ち主は必ず物語にする：年齢に合う種が無ければ、年齢を引き直す
        for (let i = 0; !seed && holders === 1 && i < 30; i++) {
          age = holderAge();
          seed = chooseSeed(ctxFor(age, { must: true }));
        }
      }

      if (seed && stories < P.storyMax + 3) {
        flushPass();
        const [a, b] = seed.stay.map(parseStay);
        const stay = Math.exp(Math.log(a) + rnd() * (Math.log(b) - Math.log(a)));
        const ex = wpick(seed.exit, e => e.p).to;
        const text = renderSeed(seed, entry, t, ex, stay, age, bill.sleepPlace);
        const title = lastTextTitle || seed.title;   // 文章ごとの題があれば、答え合わせではそれを使う
        out.push({ type: 'story', at: t, stay, seed: seed.id, title, text, age, who: whoOf(seed, age), wear: bill.wear });
        if (stay > longest.days) longest = { days: stay, label: title };
        used.add(seed.id); stories++; sinceStory = 0;
        if (seed.generic) genericCount++;
        lastSeed = seed; if ((seed.heaviness || 0) >= 2) heavy++;
        recent.push(seed); if (recent.length > 2) recent.shift();
        if (seed.next) pendingRequire = seed.next;
        if (ex === 'sleep') bill.sleepPlace = seed.sleepPlace || ({ s06a: '引き出しの奥の封筒', g05: '本棚の文庫本の間', s06b: '古い手帳のいちばん後ろのページ', g09: '小さな缶の中' }[seed.id] || 'しまい込まれた場所');
        t += stay; bill.wear += P.wear.perYearCirc * stay / YEAR + P.wear.handover;
        passStart = t;
        if (ex === 'framed' || ex === 'abroad') { end = { type: ex, at: t, bySeed: true }; break; }
        if (ex === 'stolen') { loc = 'wallet'; entry = 'stolen'; continue; }
        if (ex === 'drop') { loc = 'dropped'; continue; }
        loc = ex === 'hand' ? 'wallet' : ex;
        entry = ex === 'hand' ? 'hand' : entry;
        continue;
      }

      // 通過の人
      sinceStory++; passCount++;
      const stay = lognorm(P.wallet.median, P.wallet.sigma);
      if (stay > longest.days) longest = { days: stay, label: '名前の出てこない誰かの財布' };
      t += stay; bill.wear += P.wear.perYearCirc * stay / YEAR + P.wear.handover;
      if (nextLoc === 'special') { flushPass(); end = { type: pick(['burn', 'wash', 'abroad', 'framed']), at: t }; break; }
      if (nextLoc === 'sleep') nextLoc = 'register';    // 物語にできなかった眠りはレジへ回す（試作の簡略化）
      loc = nextLoc === 'hand' ? 'wallet' : nextLoc;
      if (nextLoc === 'hand') entry = 'hand';
      continue;
    }

    if (loc === 'sleep') {
      flushPass();
      const len = Math.min(lognorm(P.sleep.median, P.sleep.sigma), 50 * YEAR);
      const wake = Math.min(t + len, NOW);
      const real = wake - t;                       // 「いま」で打ち切ったあとの、実際の眠りの長さ
      const startY = yearOf(t);
      const peeks = [];
      const nPeek = Math.min(3, Math.floor(real / YEAR / 5));
      const usedLines = new Set();                 // 同じ気配を二度出さない
      for (let i = 0; i < nPeek; i++) {
        const py = startY + Math.round(((i + 1) / (nPeek + 1)) * real / YEAR);
        const line = pickPeek(py, usedLines);
        if (!line) continue;
        usedLines.add(line);
        peeks.push({ y: py, line });
      }
      out.push({ type: 'sleep', at: t, days: wake - t, peeks, wear: bill.wear });
      bill.asleepAtEnd = wake >= NOW;
      sleptYears += (wake - t) / YEAR;
      if ((wake - t) > longest.days) longest = { days: wake - t, label: '眠り（引き出し・封筒・本の間）' };
      bill.wear += P.wear.perYearSleep * (wake - t) / YEAR;
      t = wake;
      if (t >= NOW) { end = { type: 'player', at: NOW }; break; }
      if (rnd() < 0.2 && !pendingRequire) { end = { type: 'forgotten', at: t }; break; }
      loc = 'wallet'; entry = 'found';
      passStart = t;
      continue;
    }

    if (loc === 'dropped') {                       // 道に落ちている時間
      t += lognorm(0.3, 1.0);
      if (rnd() < 0.15) { loc = 'register'; continue; }   // 掃除で拾われて店へ
      loc = 'wallet'; entry = 'picked';
      continue;
    }
    if (loc === 'register') {
      t += lognorm(P.register.median, P.register.sigma);
      if (rnd() < P.registerToWallet) { loc = 'wallet'; entry = 'change'; }
      else loc = 'bank';
      bill.wear += P.wear.handover;
      continue;
    }
    if (loc === 'machine' || loc === 'offering') {
      t += lognorm(P.box.median, P.box.sigma);
      bill.wear += P.wear.machine;
      loc = 'bank';
      continue;
    }
    if (loc === 'bank') {
      t += lognorm(P.bank.median, P.bank.sigma);
      if (rnd() < P.bankToBoj) {
        const w = bill.wear;
        const pShred = w < P.wear.limit ? 0 : Math.min(1, (w - P.wear.limit) / 30 + 0.2);
        if (rnd() < pShred) { flushPass(); end = { type: 'shred', at: t }; break; }
      }
      loc = 'wallet'; entry = 'atm';
      continue;
    }
  }
  flushPass();
  return { bill, out, end, holders, stories, sleptYears, longest };
}

// ---- 文章にする ----
const ENDINGS = {
  shred: ['日銀の機械が、低くうなる。', '札の絵が、細かな紙片になる。', '紙片の一部は、トイレットペーパーになった。'],
  burn: ['冬の夜、台所から火が出る。', '焦げた紙の端だけが、灰の中に残っている。'],
  wash: ['洗濯機が回る。', 'ポケットから出てきたのは、ちぎれた紙の束。「あっ」。'],
  abroad: ['空港の出発ロビー。旅行者の財布に入ったまま、ゲートをくぐる。', 'この札は、二度と戻らなかった。'],
  framed: ['小さな食堂の壁。額縁の中に、千円札が一枚。「開店一号のお客さん」と添えてある。', 'もう誰の手にも渡らない。毎日、昼どきの客を眺めている。'],
  forgotten: ['誰にも見つからないまま、家は取り壊される。', 'この札が、それからどこへ行ったのかは分からない。'],
};
const ENDINGS_BY_SEED = {
  framed: ['のれんの下りた店の壁。額縁の中に、千円札が一枚。', 'もう誰の手にも渡らない。'],
  abroad: ['飛行機が、滑走路を離れる。', 'この札は、二度と戻らなかった。'],
};
const END_LABEL = { shred: '裁断', burn: '焼失', wash: '洗濯で破れる', abroad: '海外へ', framed: '額に飾られる', forgotten: '行方知れず', player: 'いま、あなたの手の中' };

function toText(r) {
  const L = [];
  const py = yearOf(r.bill.printed);
  L.push(`## ${py}年に刷られた千円札　${r.bill.serial}`);
  L.push('');
  for (const e of r.out) {
    if (e.type === 'pass') {
      L.push(`――${dur(e.days, true)}。その間に、札は${e.n}人の手を渡った。`);
      L.push('');
    } else if (e.type === 'story') {
      L.push(`**${spanStr(e.at, e.stay)}**　この人のもとに、${dur(e.stay)}`);
      L.push('');
      for (const line of e.text.split('\n')) L.push('> ' + line);
      L.push('');
    } else if (e.type === 'sleep') {
      L.push(`――${dur(e.days, true)}。`);
      for (const p of e.peeks) L.push(`　${p.y}年。${p.line}`);
      L.push('');
    }
  }
  const endY = yearOf(r.end.at);
  if (r.end.type === 'player' && r.bill.asleepAtEnd) {
    L.push(`**${endY}年**`);
    L.push('');
    L.push(`> 片付けの日。${r.bill.sleepPlace || 'しまい込まれた場所'}から、千円札が一枚出てくる。`);
    L.push(`> 今の札と、顔が違う。${py}年に刷られた札だ。`);
  } else if (r.end.type === 'player') {
    L.push(`**${endY}年**`);
    L.push('');
    L.push('> コンビニのおつりで、千円札を一枚受け取る。');
    L.push('> 少し角が丸くなっている。');
  }
  if (r.end.type === 'player') {
    L.push('');
    L.push('この千円札を、あなたなら何に使いますか？　（使う／誰かに渡す／しまっておく）');
  } else {
    L.push(`**${endY}年**`);
    L.push('');
    for (const line of (r.end.bySeed ? ENDINGS_BY_SEED[r.end.type] : ENDINGS[r.end.type])) L.push('> ' + line);
    L.push('');
    L.push('あなたの財布の千円札も、いま、誰かの一生の途中にいる。');
  }
  L.push('');
  const life = (r.end.at - r.bill.printed) / YEAR;
  L.push('---');
  L.push(`**この札の一生**：${py}年に刷られ、${Math.floor(life)}年、${r.holders}人の手を渡った。` +
    (r.sleptYears >= 1 ? `そのうち${Math.floor(r.sleptYears)}年は眠っていた。` : '') +
    `いちばん長くいたのは「${r.longest.label}」（${dur(r.longest.days)}）。最期：${END_LABEL[r.end.type]}（${endY}年）。物語になった持ち主：${r.stories}人。`);
  L.push('');
  L.push('**答え合わせ**');
  for (const e of r.out.filter(x => x.type === 'story')) L.push(`- ${dateStr(e.at)}　${e.who}（${e.title}）`);
  return L.join('\n');
}

// ---- 画面用：1枚の一生を「順に見せる単位」に並べる ----
function toEvents(r) {
  const py = yearOf(r.bill.printed);
  const items = [];
  for (const e of r.out) {
    if (e.type === 'pass') items.push({ kind: 'pass', wear: e.wear, year: yearOf(e.at), line: `――${dur(e.days, true)}。その間に、札は${e.n}人の手を渡った。` });
    else if (e.type === 'story') items.push({
      kind: 'story', wear: e.wear, year: yearOf(e.at), date: dateStr(e.at), heading: spanStr(e.at, e.stay), stay: `この人のもとに、${dur(e.stay)}`,
      // 空行で段落に分ける（画面ではタップ1回で1段落）
      paras: e.text.split(/\n\s*\n/).map(p => p.split('\n').filter(Boolean)).filter(p => p.length),
    });
    else if (e.type === 'sleep') items.push({ kind: 'sleep', wear: e.wear, year: yearOf(e.at), line: `――${dur(e.days, true)}。`, peeks: e.peeks.map(p => `${p.y}年。${p.line}`) });
  }
  const endY = yearOf(r.end.at);
  const end = { kind: 'end', year: endY, heading: `${endY}年`, player: r.end.type === 'player', wear: r.bill.wear };
  if (r.end.type === 'player' && r.bill.asleepAtEnd) end.lines = [`片付けの日。${r.bill.sleepPlace || 'しまい込まれた場所'}から、千円札が一枚出てくる。`, `今の札と、顔が違う。${py}年に刷られた札だ。`];
  else if (r.end.type === 'player') end.lines = ['コンビニのおつりで、千円札を一枚受け取る。', '少し角が丸くなっている。'];
  else end.lines = (r.end.bySeed ? ENDINGS_BY_SEED[r.end.type] : ENDINGS[r.end.type]).slice();
  end.closing = end.player ? 'この千円札を、あなたなら何に使いますか？' : 'あなたの財布の千円札も、いま、誰かの一生の途中にいる。';
  items.push(end);
  const life = (r.end.at - r.bill.printed) / YEAR;
  return {
    printedYear: py, serial: r.bill.serial, endType: r.end.type, endLabel: END_LABEL[r.end.type], items,
    reveal: r.out.filter(x => x.type === 'story').map(e => ({ date: dateStr(e.at), who: e.who, title: e.title })),
    summary: `${py}年に刷られ、${Math.floor(life)}年、${r.holders}人の手を渡った。` +
      (r.sleptYears >= 1 ? `そのうち${Math.floor(r.sleptYears)}年は眠っていた。` : '') +
      `いちばん長くいたのは「${r.longest.label}」（${dur(r.longest.days)}）。最期：${END_LABEL[r.end.type]}（${endY}年）。`,
  };
}

const SenEngine = { setSeeds, simulate, toText, toEvents, yearOf, dayOk, YEAR, END_LABEL, get SEEDS() { return SEEDS; } };
if (typeof module !== 'undefined' && module.exports) module.exports = SenEngine;
else window.SenEngine = SenEngine;
