import React, { useEffect, useRef, useState } from 'react';
import {
  addMeal,
  addWorkouts,
  getFrequentMeals,
  getLastWorkoutSession,
  getLatestWeight,
  removeRecords,
  saveTodayWeight,
  todayStr,
  undoWeight
} from '../utils/records';

const loadState = () => ({
  latest: getLatestWeight(),
  meals: getFrequentMeals(3),
  session: getLastWorkoutSession()
});

export default function QuickRecordCard({ dataVersion, isLoggedToday, onRecorded, onOpenMeal, onOpenMetrics, onOpenWorkout }) {
  const [data, setData] = useState(loadState);
  const [weight, setWeight] = useState(() => (data.latest ? Number(data.latest.weight) : null));
  const [done, setDone] = useState(null);
  const isAdjusting = useRef(false);
  const blockedUntil = useRef(0);

  useEffect(() => {
    const next = loadState();
    setData(next);
    if (!isAdjusting.current) setWeight(next.latest ? Number(next.latest.weight) : null);
    setDone((d) => (d && d.date !== todayStr() ? null : d));
  }, [dataVersion]);

  const { latest, meals, session } = data;
  const weightDone = Boolean(latest && latest.date === todayStr());
  const unchanged = weightDone && Number(latest.weight) === weight;

  const finish = (text, undo) => {
    setDone({ text, undo, date: todayStr() });
    onRecorded();
  };

  const accept = () => {
    if (Date.now() < blockedUntil.current) return false;
    blockedUntil.current = Date.now() + 1000;
    return true;
  };

  const nudge = (d) => {
    isAdjusting.current = true;
    setWeight((w) => Math.max(30, Math.min(200, Math.round((w + d) * 10) / 10)));
  };

  const recordWeight = () => {
    if (!accept()) return;
    const saved = saveTodayWeight(weight);
    isAdjusting.current = false;
    finish(`体重 ${weight.toFixed(1)}kg を記録しました`, () => undoWeight(saved));
  };

  const recordMeal = (m) => {
    if (!accept()) return;
    const id = addMeal({ ...m, entry_method: 'repeat', note: '' });
    finish(`「${m.menu_name}」を記録しました`, () => removeRecords('meals', [id]));
  };

  const recordSession = () => {
    if (!accept()) return;
    const ids = addWorkouts(session.items);
    finish(`前回と同じ運動（${session.items.length}種目）を記録しました`, () => removeRecords('workouts', ids));
  };

  const handleUndo = () => {
    done.undo();
    setDone(null);
    isAdjusting.current = false;
    onRecorded();
  };

  const stepBtn = (d) => (
    <button
      key={d}
      type="button"
      aria-label={`体重を${Math.abs(d)}kg${d > 0 ? '増やす' : '減らす'}`}
      onClick={() => nudge(d)}
      className="h-9 rounded-xl bg-white border border-slate-200 text-[11px] font-bold text-slate-700 tabular-nums cursor-pointer active:bg-slate-100"
    >
      {d > 0 ? `+${d}` : `−${Math.abs(d)}`}
    </button>
  );

  const wideBtn = 'w-full py-2.5 px-3 rounded-xl text-[11px] font-bold cursor-pointer';

  return (
    <section className="bg-white rounded-2xl p-3.5 shadow-sm border border-slate-200/80 space-y-3">
      <div>
        <h2 className="text-xs font-extrabold text-slate-800">かんたん記録</h2>
        <p className="text-[10px] text-slate-500 mt-0.5">文字を入れずに、ボタンだけで記録できます</p>
      </div>

      <div className="bg-slate-50 rounded-xl border border-slate-200/70 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2.5">
          <span className="text-[11px] font-bold text-slate-700">⚖️ 体重</span>
          {latest && (
            <span className={`text-[10px] font-bold ${weightDone ? 'text-emerald-700' : 'text-slate-500'}`}>
              {weightDone ? '今日は記録済み' : '前回の値から調整'}
            </span>
          )}
        </div>
        {weight === null ? (
          <button type="button" onClick={onOpenMetrics} className={`${wideBtn} bg-white border border-slate-200 text-slate-700`}>
            最初の体重を記録する ›
          </button>
        ) : (
          <>
            <div className="grid grid-cols-[1fr_1fr_1.6fr_1fr_1fr] gap-2.5 items-center">
              {[-0.5, -0.1].map(stepBtn)}
              <span className="text-center text-lg font-black text-slate-900 tabular-nums leading-none">
                {weight.toFixed(1)}<span className="text-[10px] font-bold text-slate-500 ml-0.5">kg</span>
              </span>
              {[0.1, 0.5].map(stepBtn)}
            </div>
            <button
              type="button"
              disabled={unchanged}
              onClick={recordWeight}
              className={`${wideBtn} ${unchanged ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80' : 'bg-teal-600 hover:bg-teal-700 text-white'}`}
            >
              {unchanged ? '✓ 記録済み' : weightDone ? `${weight.toFixed(1)}kgに直す` : `${weight.toFixed(1)}kgで記録`}
            </button>
          </>
        )}
      </div>

      <div className="bg-slate-50 rounded-xl border border-slate-200/70 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2.5">
          <span className="text-[11px] font-bold text-slate-700">🍱 食事</span>
          {meals.length > 0 && <span className="text-[10px] font-bold text-slate-500">押すと、今の時刻で記録（kcalは目安）</span>}
        </div>
        {meals.map((m) => (
          <button
            key={m.menu_name}
            type="button"
            onClick={() => recordMeal(m)}
            className={`${wideBtn} bg-white border border-emerald-200 text-slate-800 flex items-center justify-between gap-2.5`}
          >
            <span className="truncate">{m.menu_name}</span>
            <span className="text-[10px] text-emerald-700 shrink-0 tabular-nums">{m.calories || 0}kcal ＋</span>
          </button>
        ))}
        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" onClick={() => onOpenMeal('ai')} className={`${wideBtn} bg-emerald-600 hover:bg-emerald-700 text-white`}>📷 写真で記録</button>
          <button type="button" onClick={() => onOpenMeal('manual')} className={`${wideBtn} bg-white border border-slate-200 text-slate-700`}>メニューから選ぶ</button>
        </div>
      </div>

      <div className="bg-slate-50 rounded-xl border border-slate-200/70 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2.5">
          <span className="text-[11px] font-bold text-slate-700">🏋️ 運動</span>
          {isLoggedToday && <span className="text-[10px] font-bold text-emerald-700">今日は記録済み</span>}
        </div>
        {session && !isLoggedToday ? (
          <button type="button" onClick={recordSession} className={`${wideBtn} bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-between gap-2.5`}>
            <span className="truncate">前回と同じ：{session.items[0].menu_name}{session.items.length > 1 ? ` ほか${session.items.length - 1}種目` : ''}</span>
            <span className="shrink-0">記録 ＋</span>
          </button>
        ) : (
          <button type="button" onClick={onOpenWorkout} className={`${wideBtn} bg-white border border-slate-200 text-slate-700`}>
            {isLoggedToday ? 'ほかの運動も記録する ›' : '運動を選んで記録する ›'}
          </button>
        )}
      </div>

      {done && (
        <div role="status" className="sticky bottom-0 z-10 shadow-sm flex items-center justify-between gap-2.5 bg-emerald-50 border border-emerald-200/80 rounded-xl px-3 py-2">
          <span className="text-[11px] font-bold text-emerald-800 min-w-0 break-words">✓ {done.text}</span>
          <button type="button" onClick={handleUndo} className="text-[11px] font-bold text-slate-600 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 shrink-0 cursor-pointer">
            取り消す
          </button>
        </div>
      )}
    </section>
  );
}
