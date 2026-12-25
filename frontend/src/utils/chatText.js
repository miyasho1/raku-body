const CRISIS = /(死にたい|しにたい|死のう|死んでしまいたい|消えたい|消えてしまいたい|自殺|生きたくない|生きていたくない|生きてたくない|いなくなりたい|リストカット|リスカ|自傷)/;
const WORRY = /(吐いた|吐いて|吐いちゃ|吐きそう|食べ過ぎ|食べすぎ|食べたくない|食べるのが(怖|こわ)|食欲(が|も)?ない|過食|拒食|太った|太って|太っちゃ|太りたくない|痩せたい|やせたい|痩せな|体重(が|も)?(増え|減っ|ふえ|へっ)|痩せた|やせた|やせちゃ|痩せちゃ|下剤|嘔吐|もう無理|デブ)/;
const HARD = /(つらい|つらかった|辛い$|辛かった$|しんど|苦しい|落ち込|悲しい|かなしい|さみしい|さびしい|寂しい|不安)/;
const SMALL_TALK = /(疲れた|つかれた|眠い|ねむい|ひま|暇|元気|こんにち|こんばん|おはよ|おやすみ|ありがと|おつかれ|お疲れ|ただいま|なに|何|好き|[?？]$)/;
const OTHER_DAY = /(昨日|きのう|一昨日|おととい|明日(?!葉)|あした(?!ば)|来週|先週|昨夜|昨晩)/;
const NEGATIVE = /(ない|なかった|ません|ませんでした|なく|ず)$/;
const RECORDED = /(記録|入力)(した|してある|してる|済み|ずみ|しました)/;
const STOP = /^(やめる|やめた|やめとく|やっぱりやめる|キャンセル|今はいい)$/;
const LATER = /^(まだ|これから|あとで|後で|もうすぐ)/;
const YES_WORD = /^(うん|うんうん|はい|ええ|そう|そうそう|yes|ok|合ってる|あってる|そうだよ)$/i;
const NO_WORD = /^(いいえ|ううん|いや|ない|なし|no)$/i;
const NOT_NAME = /(わから|分から|忘れ|覚えて|内緒|秘密|言いたく|答えたく|寝|起き|仕事|学校|電車|バス|時間|食べ|記録|入力|やめ|あああ|ごめん|いらない|体重|無理|遅刻|お腹|おなか|いっぱい|トイレ|たぶん|多分|うーん|んー|微妙|適当)/;
const NOT_NAME_END = /((見|て|で)た|(見|て|で)ました|(見|て|で)る|した|しました|った|いた|なった|ない|なかった|ません|(食べ|し|行き|帰り)たい|(飲|読|休|住|頼)んだ|ます|けど|ので|かな|かも)$/;
const EXERCISE_WORD = /(運動|走っ|走り|ランニング|ジョギング|歩い|散歩|ウォーキング|筋トレ|トレーニング|ジム|スクワット|腹筋|背筋|腕立て|懸垂|プランク|ヨガ|ピラティス|ストレッチ|ベンチプレス|デッドリフト|水泳|泳い|プール|自転車|サイクリング|エアロバイク|なわとび|縄跳び|ダンス|サッカー|バスケ|テニス|野球|バレー|バドミントン|卓球|登山|踏み台)/;

const OTHERS = /(友達|友だち|彼氏|彼女|彼|母|父|親|妹|弟|兄|姉|みんな|子ども|子供|犬|猫|家族|先輩|後輩|先生)(が|は|も)/;
const TIME_UNIT = /\d{1,2}(?:\.\d)?\s*時間(?:半|\s*\d{1,2}\s*分)?|\d{1,3}\s*分/g;
const countTimes = (text) => (text.match(TIME_UNIT) || []).length;
const countSlots = (text) => (text.match(/(朝|昼|夜|夕|晩)(?:ごはん|ご飯|御飯|食|飯|めし)?(?:には|は|に|が)/g) || []).length;

const dropDecoration = (text) => {
  let out = text.replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200d\ufe0e\ufe0f]/gu, '').trim();
  for (let i = 0; i < 4; i += 1) {
    out = out.replace(/[!。、.,〜~♪♡♥☆★…\s]+$/u, '').replace(/(\([^()\p{L}\d]*[\^;_><´`∀ω][^()]*\)|\^[_\-]?\^)$/u, '').replace(/(\(笑\)|\(泣\)|笑+|泣)$/u, '').replace(/([^\x00-\x7f]|kg)w+$/iu, '$1').trim();
  }
  return out;
};

const trimEnd = (text) => dropDecoration(text)
  .replace(/[!。、.,〜~\s]+$/u, '')
  .replace(/(だよ|ですよ|よ)ね?ー*$/u, '')
  .replace(/(た|だ|です)ねー*$/u, '$1')
  .replace(/(た|る|い)ー+$/u, '$1')
  .replace(/(た|る|ない)わ$/u, '$1')
  .trim();
const dropFillers = (text) => {
  let out = text;
  for (let i = 0; i < 4; i += 1) {
    const next = out
      .replace(/^(うん|はい|ええ|そう|いや|えっと|えーと)[、,。!\s]+/u, '')
      .replace(/^(うん|もう|さっき|ちゃんと|今日は|今日の|今日|普通に|とりあえず|一応|少しだけ|ちょっとだけ|ちょっと|めっちゃ|全然|軽く)(?=.)/u, '')
      .replace(/^[、,\s]+/u, '');
    if (next === out) break;
    out = next;
  }
  return out;
};

const SLOT_OF = { 朝: 'breakfast', 昼: 'lunch', 夜: 'dinner', 夕: 'dinner', 晩: 'dinner' };
const MEAL_WORD = '(?:ごはん|ご飯|御飯|食|飯|めし)?';

const toSlot = (text) => {
  if (/^(間食|おやつ)$/.test(text)) return 'snack';
  if (/^(ランチ)$/.test(text)) return 'lunch';
  const m = text.match(new RegExp(`^お?(朝|昼|夜|夕|晩)${MEAL_WORD}$`));
  return m ? SLOT_OF[m[1]] : null;
};

const splitSlot = (text) => {
  const m = text.match(new RegExp(`^お?(朝|昼|夜|夕|晩)${MEAL_WORD}(?:には|は|に|も|、|:|\\s)+(.+)$`));
  return m ? { slot: SLOT_OF[m[1]], rest: dropFillers(m[2]) } : { slot: null, rest: text };
};

const undoOnly = (text) => {
  const m = text.match(/^(.*?)(だけ)?しか(食べ|飲ん|走っ|歩い|して|やって|でき)?.*(ない|なかった|ません|ませんでした)$/);
  if (!m) return text;
  const verb = { 飲ん: '飲んだ', 走っ: '走った', 歩い: '歩いた', して: 'した', やって: 'した', でき: 'した' }[m[3]] || '食べた';
  return `${m[1]}${verb}`;
};

const toWeight = (text) => {
  const m = text.match(/^(体重)?[はが:]?\s*(\d{2,3}(?:\.\d+)?)\s*(kg|キロ)?\s*(だった|でした|です)?$/i);
  if (!m) return null;
  const value = Math.round(Number(m[2]) * 10) / 10;
  return value >= 30 && value <= 200 ? { value, isExplicit: Boolean(m[1] || m[3]) } : null;
};

const TIME = /(\d{1,2}(?:\.\d)?\s*時間半?|\d{1,3}\s*分)(くらい|ぐらい|ほど|間|も|だけ)*/g;
const toMinutes = (text) => {
  const hours = text.match(/(\d{1,2}(?:\.\d)?)\s*時間(半)?/);
  const mins = text.match(/(\d{1,3})\s*分/);
  if (!hours && !mins) return null;
  const total = Math.round((hours ? Number(hours[1]) * 60 + (hours[2] ? 30 : 0) : 0) + (mins ? Number(mins[1]) : 0));
  return total >= 1 && total <= 600 ? total : null;
};

const isName = (name) => name.length > 0 && name.length <= 30 && !/^[\d.,\s]+$/.test(name) && !NOT_NAME.test(name) && !NOT_NAME_END.test(name) && !NEGATIVE.test(name);

const toExercise = (text) => {
  if (NEGATIVE.test(text) || OTHER_DAY.test(text) || OTHERS.test(text)) return null;
  const isKnown = EXERCISE_WORD.test(text);
  if (!isKnown && (NOT_NAME.test(text.replace(TIME, '')) || (/\d\s*分/.test(text) && toMinutes(text) < 5))) return null;
  if (/(たい|つもり|予定|よう|みる)$/.test(text) || (/(走る|歩く|泳ぐ|行く|する|やる)$/.test(text))) return null;
  const minutes = toMinutes(text);
  const rest = dropFillers(text.replace(TIME, '').trim()).replace(/^(家で|外で)(?=走|歩|筋トレ)/, '').replace(/^[をにで\s]+/, '');
  if (/^(ラン|ランニング|ジョギング)(を)?(した|しました|やった|してきた)?$/.test(rest) || /走(った|りました|ってきた)$/.test(rest)) return { preset: 'ラン', minutes };
  if (/^(ウォーキング|散歩)(を)?(した|しました|やった|してきた)?$/.test(rest) || /歩(いた|きました|いてきた)$/.test(rest)) return { preset: 'ウォーキング', minutes };
  if (/^ジム(に|へ|で)?(行った|行きました|行ってきた|トレーニング|トレーニングした|した)?$/.test(rest)) return { preset: 'ジム', minutes };
  if (/^筋トレ(を)?(した|しました|やった)?$/.test(rest)) return { preset: '家で筋トレ', minutes };
  const name = rest.replace(/(を|に)?(しました|してきた|した|やりました|やった|行ってきた|行った)$/, '').replace(/[をにで\s]+$/, '').trim();
  if (!isName(name) || name === '運動') return { isEmpty: true, minutes };
  return { name, minutes: isKnown ? minutes : null, isKnown };
};

const toFood = (text) => {
  const eaten = /(食べました|食べてきた|食べた|食った|飲みました|飲んできた|飲んだ)$/;
  const name = text.replace(eaten, '').replace(/(だった|でした|です)$/, '').replace(/(を|だけ|とか|のみ)+$/, '').trim();
  return { name, wasSaid: eaten.test(text) };
};

const MEALS = ['breakfast', 'lunch', 'dinner'];

export function readChatText(input, step) {
  const raw = trimEnd(input.normalize('NFKC').trim()).replace(/\d{1,2}時(半|\d{1,2}分)?(ごろ|頃|くらい)?に/g, '');
  if (!raw) return { type: 'unknown' };
  if (CRISIS.test(raw)) return { type: 'crisis' };
  if (WORRY.test(raw)) return { type: 'care' };
  if (HARD.test(raw)) return { type: 'care' };

  const isAsk = step.type === 'ask';
  if (STOP.test(raw)) return { type: isAsk ? 'later' : step.type === 'idle' ? 'unknown' : 'cancel' };
  if (OTHER_DAY.test(raw)) return { type: 'otherDay' };
  const text = undoOnly(dropFillers(raw));

  if (step.type === 'weight' || step.type === 'weightOther') {
    const weight = toWeight(text);
    return weight ? { type: 'weight', value: weight.value } : { type: 'unknown' };
  }
  if (step.type === 'check') {
    if (YES_WORD.test(raw) || /^(いい|いいです|お願い|お願いします|おねがい|記録して|大丈夫)$/.test(raw)) return { type: 'yes' };
    if (NO_WORD.test(raw) || /^(違う|ちがう|別)/.test(raw)) return { type: 'no' };
    return { type: 'unknown' };
  }
  if (countTimes(text) > 1 || countSlots(text) > 1) return { type: 'oneByOne' };
  if (step.type === 'minutes') {
    const minutes = NEGATIVE.test(text) ? null : toMinutes(/^\d{1,3}$/.test(text) ? `${text}分` : text);
    return minutes ? { type: 'minutes', minutes } : { type: 'unknown' };
  }
  if (step.type === 'amount') {
    if (NEGATIVE.test(raw)) return { type: 'unknown' };
    if (/(しっかり|多|大盛|たくさん|いっぱい|がっつり)/.test(raw)) return { type: 'amount', label: 'しっかり' };
    if (/(軽|少|ちょっと|小盛)/.test(raw)) return { type: 'amount', label: '軽め' };
    if (/(ふつう|普通|並|いつも)/.test(raw)) return { type: 'amount', label: 'ふつう' };
    return { type: 'unknown' };
  }
  if (step.type === 'slot') {
    const slot = toSlot(text.replace(/(だった|でした|です|に食べた|の)$/, ''));
    return slot ? { type: 'slot', slot } : { type: 'unknown' };
  }
  if (step.type === 'estimate') {
    if (/^(違う|ちがう|いいえ|ううん|合ってない|あってない)/.test(raw)) return { type: 'wrong' };
    if (NEGATIVE.test(raw)) return { type: 'unknown' };
    if (YES_WORD.test(raw)) return { type: 'yes' };
    if (/(多い|多め|もっと食べ)/.test(raw)) return { type: 'more' };
    if (/少な/.test(raw)) return { type: 'less' };
    return { type: 'unknown' };
  }

  if (step.type === 'exercise') {
    if (NO_WORD.test(raw) || /^(なし|特になし|とくになし|してない|何もしてない)$/.test(raw)) return { type: 'cancel' };
    if (YES_WORD.test(raw)) return { type: 'unknown' };
  }

  const weight = toWeight(text);
  const asksWeight = isAsk && step.q === 'weight';
  if (weight && step.type !== 'exercise' && (weight.isExplicit || asksWeight)) return { type: 'weight', value: weight.value };

  const { slot: saidSlot, rest } = splitSlot(text);
  const asksMeal = isAsk && MEALS.includes(step.q);
  const asksExercise = isAsk && step.q === 'exercise';
  const isOtherMeal = Boolean(saidSlot) && !(asksMeal && saidSlot === step.q);

  if (isAsk && !isOtherMeal) {
    if (LATER.test(raw) || LATER.test(rest)) return { type: 'later' };
    if (RECORDED.test(rest)) return { type: 'already' };
    if (YES_WORD.test(raw) || YES_WORD.test(rest)) return { type: 'yes' };
    if (NO_WORD.test(raw) || NO_WORD.test(rest)) return { type: 'no' };
    if (asksMeal) {
      if (/^(あまり|あんまり|ほとんど|そんなに)/.test(rest)) return { type: 'unknown' };
      if (/^(食べた|食べました|食べてきた|食べ終わった|食った|済ませた|すませた|済んだ)$/.test(rest) || (/(食べた|食べました)$/.test(rest) && toSlot(toFood(rest).name) === step.q)) return { type: 'yes' };
      if (/(食べ|食っ).*(ない|なかった|ません|ませんでした)$/.test(rest) || /^(いらない|いらなかった|抜いた|抜き|ぬいた|なし)$/.test(rest)) return { type: 'no' };
      if (new RegExp(`^お?(朝|昼|夜|夕|晩)?${MEAL_WORD}を?(抜いた|ぬいた|抜き|なし)$`).test(rest) && (toSlot(rest.replace(/を?(抜いた|ぬいた|抜き|なし)$/, '')) || step.q) === step.q) return { type: 'no' };
    }
    if (asksWeight) {
      if (/^(測った|はかった|測りました)$/.test(rest)) return { type: 'yes' };
      if (/(測|はか).*(ない|なかった|ません|ませんでした)$/.test(rest)) return { type: 'no' };
    }
    if (asksExercise) {
      if (/^(した|しました|やった|やりました|運動した|運動しました|動いた)$/.test(rest)) return { type: 'yes' };
      if (/^(休んだ|休み|サボった|さぼった)$/.test(rest)) return { type: 'no' };
      if (NEGATIVE.test(rest)) return !toMinutes(rest) && (EXERCISE_WORD.test(rest) || /^(し|して|やって|やら|動いて|動か|何もして)/.test(rest)) ? { type: 'no' } : { type: 'unknown' };
    }
  }
  if (NEGATIVE.test(rest)) return { type: 'unknown' };
  if (SMALL_TALK.test(raw)) return { type: 'talk' };

  const joined = rest.match(/^(.+)と\s*\d+\s*(?:分|時間)/);
  if (joined && !EXERCISE_WORD.test(joined[1]) && EXERCISE_WORD.test(rest)) return { type: 'oneByOne' };

  const takesExercise = step.type === 'exercise' || asksExercise;
  const isFoodSaid = Boolean(saidSlot) && !EXERCISE_WORD.test(rest);
  if ((takesExercise && !isFoodSaid && !/(食べた|食べました|飲んだ)$/.test(rest)) || (EXERCISE_WORD.test(rest) && !/(食べ|飲ん|飲み)/.test(rest))) {
    const exercise = toExercise(rest);
    if (!exercise) return { type: 'unknown' };
    if (exercise.isEmpty) return EXERCISE_WORD.test(rest) && !exercise.minutes ? { type: 'yesExercise' } : { type: 'unknown' };
    return { type: 'exercise', ...exercise };
  }

  const food = toFood(rest);
  if (!isName(food.name) || toSlot(food.name)) return { type: 'unknown' };
  if (saidSlot) return { type: 'food', name: food.name, slot: saidSlot };
  if (step.type === 'meal') return { type: 'food', name: food.name, slot: step.slot };
  if (asksMeal) return { type: 'food', name: food.name, slot: step.q };
  return food.wasSaid ? { type: 'food', name: food.name, slot: null } : { type: 'unknown' };
}
