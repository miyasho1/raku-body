import { getUserStorageData, setUserStorageData } from './authService';
import { say } from './chatTone';
import { getActivityStatus, getLatestWeight, getUnassignedMeals, hasMealInSlot, mealLabelByTime, nowTime, todayStr } from './records';

export const MEAL_SLOTS = {
  breakfast: { label: '朝ごはん', timeLabel: '朝食', defaultTime: '08:00' },
  lunch: { label: '昼ごはん', timeLabel: '昼食', defaultTime: '12:30' },
  dinner: { label: '夜ごはん', timeLabel: '夕食', defaultTime: '19:00' }
};

const readAnswers = () => {
  const all = getUserStorageData('chat_answers', {});
  return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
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
    exercise: hour >= 20 && !getActivityStatus().exercisedToday
  };
  const order = hour < 12
    ? ['weight', 'breakfast']
    : hour < 18
    ? ['breakfast', 'lunch', 'weight']
    : ['breakfast', 'lunch', 'dinner', 'exercise', 'weight'];
  return order.filter((q) => isOpen[q] && !answers[q]);
}

export function shortQuestion(q) {
  if (q === 'weight') return say('askWeight');
  if (q === 'exercise') return say('askExercise');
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

export function loadChatLog() {
  const saved = getUserStorageData('chat_log', null);
  if (!saved || saved.date !== todayStr() || !Array.isArray(saved.log)) return [];
  const log = [...saved.log];
  while (log.length > 0 && log[log.length - 1].open) log.pop();
  return log;
}

export function saveChatLog(date, log) {
  setUserStorageData('chat_log', { date, log: log.slice(-60).map(({ image: _image, ...rest }) => rest) });
}
