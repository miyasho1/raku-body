import { getUserStorageData, setUserStorageData } from './authService';

const pad = (n) => String(n).padStart(2, '0');

export const toDateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayStr = () => toDateStr(new Date());
export const nowTime = () => {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const readList = (kind) => {
  const list = getUserStorageData(kind, []);
  return Array.isArray(list) ? list : [];
};

const dateOf = (r) => (r && (r.log_date || r.date || (r.timestamp || '').slice(0, 10))) || '';
const newId = (prefix) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

const post = (url, payload) => {
  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  }).catch(() => {});
};

export function getActivityStatus() {
  const today = todayStr();
  const workouts = readList('workouts');
  const logs = readList('logs');
  const dates = new Set([...readList('meals'), ...workouts, ...readList('metrics').filter((m) => m && m.source !== 'health'), ...logs].map(dateOf).filter(Boolean));
  const cursor = new Date();
  if (!dates.has(today)) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (dates.has(toDateStr(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return {
    streak,
    exercisedToday: [...workouts, ...logs].some((r) => dateOf(r) === today)
  };
}

export const MEAL_PRESETS = [
  { name: 'サラダチキン＆おにぎり', cal: 450, p: '高', c: '普通', f: '低' },
  { name: '高タンパク和定食（焼き魚）', cal: 600, p: '高', c: '普通', f: '普通' },
  { name: '鶏胸肉とブロッコリー玄米', cal: 500, p: '高', c: '普通', f: '低' },
  { name: '豆腐と豚しゃぶサラダ', cal: 400, p: '高', c: '低', f: '低' },
  { name: '牛赤身肉ステーキセット', cal: 650, p: '高', c: '低', f: '普通' },
  { name: 'オートミール＆ヨーグルト', cal: 350, p: '普通', c: '普通', f: '低' },
  { name: 'ヘルシー自炊スープ', cal: 300, p: '普通', c: '低', f: '低' }
];

export function mealLabelByTime(time) {
  const hour = parseInt((time || nowTime()).split(':')[0], 10);
  if (hour >= 4 && hour < 11) return '朝食';
  if (hour >= 11 && hour < 16) return '昼食';
  if (hour >= 16 && hour < 22) return '夕食';
  return '間食';
}

export function estimateFromLevels({ protein, fat, carbs }) {
  return {
    protein_g: protein === '高' ? 32 : protein === '普通' ? 20 : 10,
    fat_g: fat === '低' ? 10 : fat === '普通' ? 18 : 28,
    carbs_g: carbs === '低' ? 30 : carbs === '普通' ? 65 : 95
  };
}

const isProteinDrink = (name) => /プロテイン|ホエイ|ソイ|割り）$/.test(name || '');

export function getFrequentMeals(limit = 3) {
  const slot = mealLabelByTime(nowTime());
  const groups = new Map();
  readList('meals').slice(0, 120).forEach((m) => {
    if (!m || !m.menu_name || isProteinDrink(m.menu_name)) return;
    const g = groups.get(m.menu_name) || { meal: m, count: 0, slotCount: 0 };
    g.count += 1;
    if (mealLabelByTime(m.meal_time || (m.timestamp || '').slice(11, 16) || '12:00') === slot) g.slotCount += 1;
    groups.set(m.menu_name, g);
  });
  return [...groups.values()]
    .sort((a, b) => b.slotCount - a.slotCount || b.count - a.count)
    .slice(0, limit)
    .map((g) => g.meal);
}

const todayMeals = () => {
  const today = todayStr();
  return readList('meals').filter((m) => dateOf(m) === today);
};

export function hasMealInSlot(slot) {
  return todayMeals().some((m) => m.meal_slot === slot);
}

export function getUnassignedMeals() {
  return todayMeals().filter((m) => !m.meal_slot && !isProteinDrink(m.menu_name));
}

export function setMealSlot(id, slot) {
  setUserStorageData('meals', readList('meals').map((m) => {
    if (m.id !== id) return m;
    const { meal_slot: _removed, ...rest } = m;
    return slot ? { ...rest, meal_slot: slot } : rest;
  }));
}

export function addMeal(fields, time = nowTime(), extra = {}) {
  const today = todayStr();
  const payload = {
    meal_type: time,
    meal_time: time,
    menu_name: fields.menu_name,
    calories: fields.calories || 0,
    protein_level: fields.protein_level || '普通',
    carbs_level: fields.carbs_level || '普通',
    fat_level: fields.fat_level || '普通',
    protein_g: fields.protein_g || 0,
    fat_g: fields.fat_g || 0,
    carbs_g: fields.carbs_g || 0,
    ...(fields.fiber_g !== undefined ? { fiber_g: fields.fiber_g } : {}),
    ...(fields.salt_g !== undefined ? { salt_g: fields.salt_g } : {}),
    entry_method: fields.entry_method || 'manual',
    image_url: '',
    note: fields.note || '',
    ...extra
  };
  const id = newId('meal');
  setUserStorageData('meals', [{ id, ...payload, log_date: today, timestamp: `${today} ${time}:00` }, ...readList('meals')]);
  post('/api/meals', payload);
  return id;
}

export function getLastWorkoutSession() {
  const today = todayStr();
  const past = readList('workouts').filter((w) => w && w.menu_name && dateOf(w) && dateOf(w) < today);
  if (past.length === 0) return null;
  const date = past.map(dateOf).sort().pop();
  return { date, items: past.filter((w) => dateOf(w) === date).reverse() };
}

export function addWorkouts(items, method = 'repeat') {
  const today = todayStr();
  const time = nowTime();
  const added = items.map((w) => {
    const payload = {
      workout_type: w.workout_type || 'home',
      menu_name: w.menu_name,
      sets: w.sets,
      reps: w.reps,
      weight: w.weight || 0,
      duration_min: w.duration_min || 0,
      ...(w.unit ? { unit: w.unit } : {}),
      entry_method: method,
      note: ''
    };
    post('/api/workouts', payload);
    return { id: newId('w'), ...payload, log_date: today, timestamp: `${today} ${time}:00` };
  });
  setUserStorageData('workouts', [...[...added].reverse(), ...readList('workouts')]);
  return added.map((a) => a.id);
}

export function getLastEntryFor(name) {
  return readList('workouts').find((w) => w && w.menu_name === name) || null;
}

export function getLatestWeight() {
  const sorted = readList('metrics').filter((m) => m && Number.isFinite(Number(m.weight)) && m.date).sort((a, b) => a.date.localeCompare(b.date));
  return sorted[sorted.length - 1] || null;
}

export function saveTodayWeight(weight) {
  const today = todayStr();
  const list = [...readList('metrics')];
  const idx = list.findIndex((m) => m.date === today);
  const previous = idx >= 0 ? list[idx] : null;
  if (idx >= 0) list[idx] = { ...list[idx], weight, source: 'manual' };
  else list.push({ id: newId('metric'), date: today, weight });
  setUserStorageData('metrics', list);
  post('/api/metrics', { weight });
  return { date: today, previous };
}

export function undoWeight({ date, previous }) {
  const list = readList('metrics').filter((m) => m.date !== date);
  setUserStorageData('metrics', previous ? [...list, previous] : list);
}

export function getLatestBodyFat() {
  const sorted = readList('metrics').filter((m) => m && m.date && Number(m.body_fat) > 0).sort((a, b) => a.date.localeCompare(b.date));
  return sorted.length > 0 ? Number(sorted[sorted.length - 1].body_fat) : null;
}

export function removeRecords(kind, ids) {
  setUserStorageData(kind, readList(kind).filter((r) => !ids.includes(r.id)));
}

export function summarizeToday() {
  const today = todayStr();
  const meals = todayMeals();
  const workouts = readList('workouts');
  const active = [...workouts, ...readList('logs')];
  const start = new Date();
  start.setDate(start.getDate() - 6);
  const from = toDateStr(start);
  const sum = (key) => Math.round(meals.reduce((total, m) => total + (Number(m[key]) || 0), 0));
  const latest = getLatestWeight();
  return {
    mealCount: meals.length,
    calories: sum('calories'),
    protein: sum('protein_g'),
    exercises: workouts.filter((w) => dateOf(w) === today).map((w) => `${w.menu_name}${w.duration_min ? ` ${w.duration_min}分` : ''}`),
    exercised: active.some((r) => dateOf(r) === today),
    activeDays: new Set(active.map(dateOf).filter((d) => d >= from && d <= today)).size,
    weight: latest && latest.date === today ? Number(latest.weight) : null
  };
}
