import { getUserStorageData, setUserStorageData } from './authService';
import { say } from './chatTone';
import { getActivityStatus, getLatestWeight, getUnassignedMeals, hasMealInSlot, mealLabelByTime, nowTime, summarizeToday, toDateStr, todayStr } from './records';

export const MEAL_SLOTS = {
  breakfast: { label: '朝ごはん', timeLabel: '朝食', defaultTime: '08:00' },
  lunch: { label: '昼ごはん', timeLabel: '昼食', defaultTime: '12:30' },
  dinner: { label: '夜ごはん', timeLabel: '夕食', defaultTime: '19:00' }
};

export const MOODS = [
  { id: 'good', label: 'いい感じ', reply: 'reviewGood' },
  { id: 'normal', label: 'ふつう', reply: 'reviewNormal' },
  { id: 'bad', label: 'いまいち', reply: 'reviewBad' }
];

export const PLANS = [
  { id: 'log', label: 'ごはんを記録する' },
  { id: 'move', label: '少し体を動かす' },
  { id: 'sleep', label: '早めに寝る' }
];

export function readMood(text) {
  if (text.length > 20 || /食べ|飲ん|飲み|\d|走|歩|って言/.test(text)) return null;
  const isDenied = /ない|なかった/.test(text);
  if (/いまいち|イマイチ|微妙|だめ|ダメ|最悪|疲れ|つかれ|よくな|良くな|うまくいかな/.test(text)) return 'bad';
  if (/ふつう|普通|まあまあ|まぁまぁ|ぼちぼち|いつも(通|どお)/.test(text)) return isDenied ? null : 'normal';
  if (/いい感じ|良かった|よかった|最高|楽し|いい(1|一)?日|充実|がんば|頑張/.test(text)) return isDenied ? null : 'good';
  return null;
}

export function readPlan(text) {
  if (/^(とくに|特に)?(なし|ない|ないよ|決めない|いい|いいや|大丈夫)$/.test(text.replace(/[。！!]+$/, ''))) return 'none';
  if (/ない$/.test(text)) return null;
  if (/寝|睡眠/.test(text)) return 'sleep';
  if (/運動|体を動|動く|動か|歩|筋トレ|ラン|走|ジム/.test(text)) return 'move';
  if (/記録|写真/.test(text)) return 'log';
  return null;
}

const readAnswers = () => {
  const all = getUserStorageData('chat_answers', {});
  return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
};

export const getAnswer = (key, date = todayStr()) => {
  const value = (readAnswers()[date] || {})[key];
  return value === undefined ? null : value;
};

export function setAnswer(key, value, date = todayStr()) {
  const all = readAnswers();
  const day = { ...(all[date] || {}) };
  if (value === null) delete day[key];
  else day[key] = value;
  setUserStorageData('chat_answers', { ...all, [date]: day });
}

export function getPendingQuestions() {
  const hour = new Date().getHours();
  if (hour < 4) return [];
  const answers = readAnswers()[todayStr()] || {};
  const latest = getLatestWeight();
  const isOpen = {
    weight: !(latest && latest.date === todayStr()),
    breakfast: !hasMealInSlot('breakfast'),
    lunch: hour >= 12 && !hasMealInSlot('lunch'),
    dinner: hour >= 18 && !hasMealInSlot('dinner'),
    exercise: hour >= 20 && !getActivityStatus().exercisedToday,
    review: hour >= 20
  };
  const order = hour < 12
    ? ['weight', 'breakfast']
    : hour < 18
    ? ['breakfast', 'lunch', 'weight']
    : ['breakfast', 'lunch', 'dinner', 'exercise', 'weight', 'review'];
  return order.filter((q) => isOpen[q] && !answers[q]);
}

export function shortQuestion(q) {
  if (q === 'weight') return say('askWeight');
  if (q === 'exercise') return say('askExercise');
  if (q === 'review') return say('askReview');
  return say('askMeal', MEAL_SLOTS[q].label);
}

export function questionText(q) {
  const latest = q === 'weight' ? getLatestWeight() : null;
  return latest ? `${shortQuestion(q)}（前回は${Number(latest.weight).toFixed(1)}kg）` : shortQuestion(q);
}

export function greeting() {
  const hour = new Date().getHours();
  if (hour < 4) return say('late');
  if (hour < 12) return say('morning');
  if (hour < 18) return say('daytime');
  return say('night');
}

export function planReminder() {
  const hour = new Date().getHours();
  if (hour < 4 || hour >= 12) return null;
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const plan = PLANS.find((p) => p.id === (readAnswers()[toDateStr(yesterday)] || {}).plan);
  return plan ? say('planReminder', plan.label) : null;
}

export function daySummary() {
  const s = summarizeToday();
  const weightText = s.weight === null ? '記録なし' : `${s.weight.toFixed(1)}kg`;
  const exerciseText = s.exercises.length > 0
    ? `${s.exercises.slice(0, 3).join('、')}${s.exercises.length > 3 ? ` ほか${s.exercises.length - 3}件` : ''}`
    : s.exercised ? '記録あり' : '記録なし';
  return {
    text: [
      `🍽 食事・飲み物　${s.mealCount > 0 ? `${s.mealCount}件（記録した分の合計 約${s.calories.toLocaleString()}kcal${s.protein > 0 ? `・たんぱく質 約${s.protein}g` : ''}）` : '記録なし'}`,
      `🏃 運動　${exerciseText}`,
      `⚖️ 体重　${weightText}`,
      ...(s.activeDays > 0 ? [`📅 今日までの7日間で、運動を記録した日　${s.activeDays}日`] : [])
    ].join('\n'),
    aiText: `食事・飲み物の記録 ${s.mealCount}件\n運動 ${exerciseText}`,
    comment: say(s.exercised ? 'reviewMove' : s.mealCount >= 3 ? 'reviewMeals' : 'reviewThanks')
  };
}

const toMinutes = (time) => {
  const [h, m] = (time || '').split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : 0;
};

export function savedMealsFor(slot) {
  const target = toMinutes(MEAL_SLOTS[slot].defaultTime);
  const distance = (meal) => Math.abs(toMinutes(meal.meal_time) - target);
  return getUnassignedMeals()
    .sort((a, b) => distance(a) - distance(b))
    .map((meal) => ({ meal, isLikely: Boolean(meal.meal_time) && mealLabelByTime(meal.meal_time) === MEAL_SLOTS[slot].timeLabel }));
}

export function mealTimeFor(slot) {
  const now = nowTime();
  if (!MEAL_SLOTS[slot]) return now;
  return mealLabelByTime(now) === MEAL_SLOTS[slot].timeLabel ? now : MEAL_SLOTS[slot].defaultTime;
}

const closeLog = (log) => {
  const closed = [...log];
  while (closed.length > 0 && closed[closed.length - 1].open) closed.pop();
  return closed;
};

const readChat = () => {
  const saved = getUserStorageData('chat_log', null);
  if (!saved || !Array.isArray(saved.log)) return { log: [], past: [] };
  const past = Array.isArray(saved.past) ? saved.past : [];
  if (saved.date === todayStr()) return { log: closeLog(saved.log), past };
  return { log: [], past: [...past, ...closeLog(saved.log).map((m) => ({ ...m, day: saved.date }))].slice(-200) };
};

export const loadChatLog = () => readChat().log;
export const loadPastChat = () => readChat().past;

export function saveChatLog(date, log) {
  const { past } = readChat();
  setUserStorageData('chat_log', { date, past, log: log.slice(-80).map(({ image: _image, ...rest }) => rest) });
}

export function clearChat() {
  setUserStorageData('chat_log', { date: todayStr(), past: [], log: [] });
}
