import React, { useEffect, useRef, useState } from 'react';
import { WeightSelect } from './NumberSelect';
import { analyzeMealImage, getStoredGeminiKey, isUnder18 } from '../utils/geminiAnalyzer';
import NotificationSettings from './NotificationSettings';
import { MEAL_SLOTS, MOODS, PLANS, clearChat, getAnswer, daySummary, getPendingQuestions, greeting, loadChatLog, loadPastChat, mealTimeFor, planReminder, questionText, readMood, readPlan, saveChatLog, savedMealsFor, setAnswer } from '../utils/chatFlow';
import { AI_MAX_TURNS, allowAiTalk, isAiTalkAllowed, replyWithAi } from '../utils/chatAi';
import { getSavedGoal, goalLabel } from '../utils/goals';
import { TONES, getTone, say, setTone } from '../utils/chatTone';
import { readChatText } from '../utils/chatText';
import {
  MEAL_PRESETS,
  addMeal,
  addWorkouts,
  estimateFromLevels,
  getFrequentMeals,
  getLastWorkoutSession,
  getLatestWeight,
  hasMealInSlot,
  nowTime,
  removeRecords,
  saveTodayWeight,
  setMealSlot,
  todayStr,
  undoWeight
} from '../utils/records';

const AMOUNTS = [
  { label: '軽め', calories: 300, level: '低' },
  { label: 'ふつう', calories: 500, level: '普通' },
  { label: 'しっかり', calories: 750, level: '高' }
];

const EXERCISES = [
  { label: 'ウォーキング', name: 'ウォーキング', type: 'home' },
  { label: 'ラン', name: 'ジョギング', type: 'home' },
  { label: '家で筋トレ', name: '筋トレ（種目なし）', type: 'home' },
  { label: 'ジム', name: 'ジムでトレーニング（種目なし）', type: 'gym' }
];

let messageSeq = 0;
const makeMessage = (from, text, extra = {}) => {
  messageSeq += 1;
  return { id: `${Date.now()}_${messageSeq}`, from, text, time: nowTime(), ...extra };
};

const PHOTO_SENT = '📷 写真を送ったよ';

const ANALYSIS_TIMEOUT_MS = 45000;

const AI_TIMEOUT_MS = 30000;

const AI_SENDS = 'ふり返りの会話、今日の気分、今日の記録のまとめ（食事の件数と運動）、体づくりの目標を、GoogleのGeminiに送ります。体重とカロリーは、自分で書かないかぎり送りません。次からは、確認なしで、気分を答えるとすぐに送ります。チャットの右上の「設定」で、いつでもオフにできます。無料のキーでは、Googleの人が見ることがあります。名前や体のことなど、人に知られたくないことは書かないでください。AIは間違えることがあります。18歳以上の人だけが使えます。';

const AI_NOTICE = `「AIと話す」を押すと、${AI_SENDS}`;

const TYPING_MS = 500;

const dayLabel = (day) => {
  const [, m, d] = day.split('-').map(Number);
  return `${m}月${d}日`;
};

const withTimeout = (promise, ms) => Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(null), ms))]);

const slotLabel = (slot) => (MEAL_SLOTS[slot] ? MEAL_SLOTS[slot].label : '間食');

const RobotIcon = () => (
  <span aria-hidden="true" className="w-8 h-8 rounded-full bg-blue-600 text-white text-xs font-black flex items-center justify-center shrink-0">ら</span>
);

export default function ChatScreen({ user, onRecorded, onBack, onOpenMenu }) {
  const [log, setLog] = useState(loadChatLog);
  const [past, setPast] = useState(loadPastChat);
  const [shown, setShown] = useState(() => loadChatLog().length);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [keyboard, setKeyboard] = useState(null);
  const [isAiAllowed, setIsAiAllowed] = useState(isAiTalkAllowed);
  const [step, setStep] = useState({ type: 'start' });
  const [text, setText] = useState('');
  const [pickedWeight, setPickedWeight] = useState('');
  const [tone, setToneState] = useState(getTone);
  const [undoable, setUndoable] = useState(null);
  const dateRef = useRef(todayStr());
  const skippedRef = useRef(new Set());
  const lockRef = useRef(0);
  const stepRef = useRef(step);
  const mountedRef = useRef(true);
  const fileRef = useRef(null);
  const imagesRef = useRef([]);
  const scrollerRef = useRef(null);
  stepRef.current = step;
  const hasKey = Boolean(getStoredGeminiKey());
  const beforeReviewRef = useRef({ review: null, plan: null });

  const isTyping = shown < log.length;

  const push = (...messages) => setLog((prev) => [...prev.map((m) => (m.open ? { ...m, open: false } : m)), ...messages]);
  const bot = (t) => makeMessage('bot', t);
  const ask = (t) => makeMessage('bot', t, { open: true });
  const me = (t) => makeMessage('me', t);
  const note = (t, open = false) => makeMessage('note', t, open ? { open: true } : {});

  const advance = (before = []) => {
    const next = getPendingQuestions().find((q) => !skippedRef.current.has(q));
    if (next) {
      push(...before, ask(questionText(next)));
      setStep({ type: 'ask', q: next });
      return;
    }
    const isLate = new Date().getHours() >= 20 || new Date().getHours() < 4;
    push(...before, ask(say(isLate ? 'finishNight' : 'finish')));
    setStep({ type: 'idle' });
  };

  const restart = () => {
    dateRef.current = todayStr();
    skippedRef.current = new Set();
    setUndoable(null);
    const saved = loadChatLog();
    const reminder = planReminder();
    setPast(loadPastChat());
    setLog(saved);
    setShown(saved.length);
    if (saved.length === 0) advance([bot(greeting()), ...(reminder ? [bot(reminder)] : [])]);
    else if ((saved[saved.length - 1].text === PHOTO_SENT || saved[saved.length - 1].isPhoto)) advance([note('さっきの写真は、読み取りが途中で止まりました（写真は送られていることがあります）。よかったら、もう一度送ってください')]);
    else advance();
  };

  const scrollToEnd = () => {
    const scroller = scrollerRef.current;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  };

  const changeTone = (id) => {
    if (id === tone || step.type === 'busy') return;
    setTone(id);
    setToneState(id);
    if (step.type === 'ask') push(bot(say('switched')), ask(questionText(step.q)));
    else if (step.type === 'plan') push(bot(say('switched')), ask(say('askPlan')));
    else push(ask(say('switched')));
  };

  useEffect(() => {
    mountedRef.current = true;
    restart();
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const isNewDay = dateRef.current !== todayStr();
      const current = stepRef.current.type;
      if (current === 'busy') return;
      if (isNewDay || (current === 'idle' && getPendingQuestions().length > 0)) restart();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      mountedRef.current = false;
      imagesRef.current.forEach((url) => URL.revokeObjectURL(url));
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    if (log.length > 0 && dateRef.current === todayStr()) saveChatLog(dateRef.current, log);
  }, [log]);

  useEffect(() => {
    scrollToEnd();
  }, [shown, step, keyboard, past]);

  useEffect(() => {
    if (shown >= log.length) return undefined;
    let next = shown;
    while (next < log.length && log[next].from !== 'bot') next += 1;
    if (next > shown) {
      setShown(next);
      return undefined;
    }
    const isCalm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(() => setShown(shown + 1), isCalm ? 0 : TYPING_MS);
    return () => clearTimeout(timer);
  }, [log, shown]);

  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return undefined;
    const fit = () => {
      const isOpen = window.innerWidth < 640 && window.innerHeight - view.height > 120 && view.scale === 1;
      setKeyboard(isOpen ? { top: view.pageTop, height: view.height } : null);
    };
    view.addEventListener('resize', fit);
    view.addEventListener('scroll', fit);
    return () => {
      view.removeEventListener('resize', fit);
      view.removeEventListener('scroll', fit);
    };
  }, []);

  const guarded = (fn) => () => {
    if (Date.now() < lockRef.current) return;
    lockRef.current = Date.now() + 350;
    if (dateRef.current !== todayStr()) {
      restart();
      return;
    }
    fn();
  };

  const recorded = (messages, undo, answerKey) => {
    const saved = messages[messages.length - 1];
    const date = todayStr();
    if (answerKey) setAnswer(answerKey, null, date);
    setUndoable({
      id: saved.id,
      run: undo
    });
    onRecorded();
    advance(messages);
  };

  const handleUndo = () => {
    undoable.run();
    setUndoable(null);
    onRecorded();
    advance([me('取り消す'), bot(say('undone'))]);
  };

  const cancel = (said = 'やめる') => {
    const q = step.slot || (step.type.startsWith('weight') ? 'weight' : step.type === 'slot' ? null : 'exercise');
    if (q) skippedRef.current.add(q);
    advance([me(said), bot(say('canceled'))]);
  };

  const askSlot = () => {
    push(me('食事を記録'), ask('いつのごはん？'));
    setStep({ type: 'slot' });
  };

  const assignMeal = (slot, meal, said = `記録済みの「${meal.menu_name}」`) => {
    setMealSlot(meal.id, slot);
    recorded([me(said), bot(say('gotSaved')), note(`「${meal.menu_name}」を${slotLabel(slot)}にしました`)], () => setMealSlot(meal.id, null), slot);
  };

  const askMeal = (slot, before) => {
    push(
      ...before,
      ask(hasKey ? `${say('whatMeal')}${say('wantPhoto')}` : say('whatMeal'))
    );
    setStep({ type: 'meal', slot });
  };

  const saveMeal = (slot, fields, said, extra) => {
    const time = mealTimeFor(slot);
    const id = addMeal(fields, time, { ...extra, meal_slot: slot });
    recorded(
      [...(said ? [me(said)] : []), bot(say('gotMeal')), note(`${slotLabel(slot)}（${time}）に「${fields.menu_name}」（約${fields.calories}kcal）を記録しました`)],
      () => removeRecords('meals', [id]),
      MEAL_SLOTS[slot] ? slot : null
    );
  };

  const showPhoto = (file, label) => {
    const image = URL.createObjectURL(file);
    imagesRef.current.push(image);
    return makeMessage('me', label, { image });
  };

  const analyzePhoto = async (slot, file, before) => {
    push(...before, ask(say('waitPhoto')));
    setStep({ type: 'busy', label: '写真をGoogleのGeminiに送って分析中...' });
    const analysis = await withTimeout(analyzeMealImage(file), ANALYSIS_TIMEOUT_MS);
    if (!mountedRef.current) return;
    if (dateRef.current !== todayStr()) {
      restart();
      return;
    }
    if (!analysis) {
      push(ask(say('failPhoto')));
      setStep({ type: 'meal', slot });
      return;
    }
    showEstimate(slot, analysis, 1, []);
  };

  const handlePhoto = (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file || step.type === 'busy') return;
    if (dateRef.current !== todayStr()) {
      restart();
      return;
    }
    const known = step.slot || (step.type === 'ask' ? step.q : null);
    const slot = MEAL_SLOTS[known] || known === 'snack' ? known : null;
    if (!hasKey) {
      push(
        showPhoto(file, '📷 写真を載せたよ'),
        ask(slot ? say('whatMeal') : 'いつのごはん？'),
        note(`写真の読み取りはしていません（写真はどこにも送っていません）。${isUnder18() ? 'AIは18歳以上の人だけが使えます。ボタンか文字で記録できます' : '右上のメニューの「AI（Gemini）の設定」をすると、写真からカロリーなどを推定できます'}`, true)
      );
      setStep(slot ? { type: 'meal', slot } : { type: 'slot' });
      return;
    }
    if (!slot) {
      push(showPhoto(file, '📷 写真を載せたよ'), ask('いつのごはん？'), note('選ぶと、写真をGoogleのGeminiへ送って読み取ります', true));
      setStep({ type: 'slot', file });
      return;
    }
    analyzePhoto(slot, file, [showPhoto(file, PHOTO_SENT)]);
  };

  const chooseSlot = (slot, said) => {
    if (step.file) analyzePhoto(slot, step.file, [makeMessage('me', said, { isPhoto: true })]);
    else if (step.name) answerFood(slot, step.name, said);
    else askMeal(slot, [me(said)]);
  };

  const showEstimate = (slot, analysis, factor, before) => {
    const orig = analysis.ai_original || {};
    const scaled = (v, digits) => Number(((Number(v) || 0) * factor).toFixed(digits));
    const estimate = {
      menu_name: analysis.meal_name,
      calories: scaled(orig.calories, 0),
      protein_g: scaled(orig.protein_g, 1),
      fat_g: scaled(orig.fat_g, 1),
      carbs_g: scaled(orig.carbs_g, 1),
      fiber_g: scaled(orig.fiber_g, 1),
      salt_g: scaled(orig.salt_g, 1)
    };
    const hasMissing = ['protein_g', 'fat_g', 'carbs_g', 'fiber_g', 'salt_g'].some((k) => orig[k] === null || orig[k] === undefined);
    const basis = factor === 1 ? 'はAIの推定です。' : `は、AIの推定から量を${factor > 1 ? '増やした' : '減らした'}目安です。`;
    push(...before, ask(`「${estimate.menu_name}」かな？合ってる？`), note(`約${estimate.calories}kcal（たんぱく質${estimate.protein_g}g・脂質${estimate.fat_g}g・炭水化物${estimate.carbs_g}g）${basis}${hasMissing ? '読み取れなかった項目は0にしています。' : ''}`, true));
    setStep({ type: 'estimate', slot, analysis, factor, estimate });
  };

  const saveEstimate = (said = 'これで記録') => {
    const { slot, analysis, estimate } = step;
    saveMeal(slot, {
      ...estimate,
      protein_level: estimate.protein_g >= 30 ? '高' : estimate.protein_g >= 15 ? '普通' : '低',
      carbs_level: estimate.carbs_g <= 40 ? '低' : estimate.carbs_g <= 85 ? '普通' : '高',
      fat_level: estimate.fat_g <= 15 ? '低' : estimate.fat_g <= 30 ? '普通' : '高',
      entry_method: 'chat_photo'
    }, said, { analysis_json: JSON.stringify({ ...analysis, ...estimate, meal_name: estimate.menu_name, image_url: '' }) });
  };

  const askAmount = (slot, name, said = name) => {
    push(me(said), ask(`${said === name ? '' : `「${name}」だね。`}${say('howMuch')}`), note('カロリーなどは、食べ物の名前は使わず、量だけで決めるおおよその目安です', true));
    setStep({ type: 'amount', slot, name });
  };

  const saveWeight = (value, said = `${value.toFixed(1)}kg`) => {
    const previous = getLatestWeight();
    const saved = saveTodayWeight(value);
    const diff = previous && previous.date < todayStr() ? Math.round((value - Number(previous.weight)) * 10) / 10 : null;
    const diffText = diff === null ? '' : diff === 0 ? '（前回と同じ）' : `（前回との差 ${diff > 0 ? '+' : '−'}${Math.abs(diff).toFixed(1)}kg）`;
    recorded([me(said), bot(say('gotWeight')), note(`体重 ${value.toFixed(1)}kg を記録しました${diffText}`)], () => undoWeight(saved), 'weight');
  };

  const askExercise = (before) => {
    push(...before, ask(say('whatExercise')));
    setStep({ type: 'exercise' });
  };

  const askMinutes = (exercise, said = exercise.label) => {
    push(me(said), ask(`${said === exercise.label ? '' : `「${exercise.label}」だね。`}${say('howLong')}`));
    setStep({ type: 'minutes', exercise });
  };

  const saveExercise = (items, method, said, summary) => {
    const ids = addWorkouts(items, method);
    recorded([me(said), bot(say('gotExercise')), note(`${summary}を記録しました`)], () => removeRecords('workouts', ids), 'exercise');
  };

  const saveMinutes = (exercise, minutes, said) => saveExercise(
    [{ workout_type: exercise.type, menu_name: exercise.name, sets: 1, reps: 1, duration_min: minutes }],
    'chat',
    said,
    `${exercise.label} ${minutes}分`
  );

  const skip = (q, said, reply) => {
    skippedRef.current.add(q);
    advance([me(said), bot(reply)]);
  };

  const answerNo = (q, value, said, reply) => {
    const date = todayStr();
    const answer = bot(reply);
    setAnswer(q, value, date);
    setUndoable({ id: answer.id, run: () => setAnswer(q, null, date) });
    advance([me(said), answer]);
  };

  const answerMood = (mood, said) => {
    const { text: summary, aiText, comment } = daySummary();
    beforeReviewRef.current = { review: getAnswer('review'), plan: getAnswer('plan') };
    setAnswer('review', mood.id);
    onRecorded();
    const opening = [me(said), bot(say(mood.reply)), note(`気分を「${mood.label}」で記録しました`), bot(say('reviewIntro')), note(summary)];
    if (!hasKey) {
      push(...opening, bot(comment), ask(say('askPlan')));
      setStep({ type: 'plan' });
      return;
    }
    const talk = { mood, summary: aiText, turns: [{ from: 'me', text: said }] };
    if (isAiAllowed) {
      askAi(talk, opening);
      return;
    }
    push(...opening, bot(comment), ask('このあと、AIと少し話す？'), note(AI_NOTICE, true));
    setStep({ type: 'aiConsent', talk });
  };

  const askPlan = (before) => {
    push(...before, ask(say('askPlan')));
    setStep({ type: 'plan' });
  };

  const askAi = async (talk, before) => {
    push(...before);
    setStep({ type: 'busy', label: 'AIが返事を考えています...' });
    const isLast = talk.turns.filter((t) => t.from === 'me').length >= AI_MAX_TURNS;
    const answer = await withTimeout(replyWithAi({
      tone: getTone(),
      moodLabel: talk.mood.label,
      goal: getSavedGoal() ? goalLabel(getSavedGoal()) : '未設定',
      summary: talk.summary,
      turns: talk.turns,
      isLast
    }), AI_TIMEOUT_MS);
    if (!mountedRef.current) return;
    if (dateRef.current !== todayStr()) {
      restart();
      return;
    }
    if (!answer) {
      const failed = note('AIの返事を出せませんでした。ここからは、決まった文で答えます');
      if (talk.support) advance([failed]);
      else askPlan([failed]);
      return;
    }
    const reply = makeMessage('bot', answer.reply, { ai: true });
    const turns = answer.reply ? [...talk.turns, { from: 'bot', text: answer.reply }] : talk.turns;
    if (answer.support) {
      push(...(answer.reply ? [reply] : []), makeMessage('help', 'この返事は自動なので、人には届いていません。つらいときは、身近な人や、次の窓口に話してください。', { open: true }));
      setStep({ type: 'aiTalk', suggestions: [], support: true, talk: { ...talk, turns, support: true } });
      return;
    }
    if (isLast) {
      if (talk.support) advance([reply]);
      else askPlan([reply]);
      return;
    }
    push(reply);
    setStep({ type: 'aiTalk', suggestions: answer.suggestions, support: talk.support, talk: { ...talk, turns } });
  };

  const sayToAi = (said) => askAi({ ...step.talk, turns: [...step.talk.turns, { from: 'me', text: said }] }, [me(said)]);

  const setAiAllowed = (allowed) => {
    allowAiTalk(allowed);
    setIsAiAllowed(allowed);
    if (!allowed && step.type === 'aiTalk') {
      setIsSheetOpen(false);
      const ended = note('AIとの会話を終わりました。ここからは、決まった文で答えます');
      if (step.support) advance([ended]);
      else askPlan([ended]);
    }
  };

  const answerPlan = (id, said) => {
    const date = todayStr();
    const plan = PLANS.find((p) => p.id === id);
    const before = beforeReviewRef.current;
    const answer = bot(plan ? say('gotPlan', plan.label) : say('noPlan'));
    setAnswer('plan', id, date);
    setUndoable({ id: answer.id, run: () => {
      setAnswer('plan', before.plan, date);
      setAnswer('review', before.review, date);
    } });
    advance([me(said), answer]);
  };

  const getOptions = () => {
    const cancelOption = { label: 'やめる', run: () => cancel() };
    if (step.type === 'ask' && step.q === 'review') {
      return [
        ...MOODS.map((m) => ({ label: m.label, main: true, run: (said = m.label) => answerMood(m, said) })),
        { label: 'あとで話す', run: (said = 'あとで話す') => skip('review', said, say('reviewLater')) },
        { label: '今日は話さない', run: (said = '今日は話さない') => {
          if (getAnswer('review')) advance([me(said), bot(say('reviewNone'))]);
          else answerNo('review', 'skipped', said, say('reviewNone'));
        } }
      ];
    }
    if (step.type === 'aiConsent') {
      return [
        { label: 'AIと話す', sub: '18歳以上', main: true, run: (said = 'AIと話す') => {
          setAiAllowed(true);
          askAi(step.talk, [me(said)]);
        } },
        { label: 'AIを使わない', run: (said = 'AIを使わない') => askPlan([me(said)]) }
      ];
    }
    if (step.type === 'aiTalk') {
      return [
        ...step.suggestions.map((s) => ({ key: s, label: s, run: () => sayToAi(s) })),
        { label: '今日はここまで', main: true, run: (said = '今日はここまで') => {
          if (step.support) advance([me(said)]);
          else askPlan([me(said)]);
        } }
      ];
    }
    if (step.type === 'plan') {
      return [
        ...PLANS.map((p) => ({ label: p.label, main: true, run: () => answerPlan(p.id, p.label) })),
        { label: 'とくに決めない', run: () => answerPlan('none', 'とくに決めない') }
      ];
    }
    if (step.type === 'ask' && step.q === 'weight') {
      return [
        { label: '測った', main: true, run: (said = '測った') => {
          const latest = getLatestWeight();
          push(me(said), ask(say('whatWeight')));
          setPickedWeight('');
          setStep({ type: latest ? 'weight' : 'weightOther' });
        } },
        { label: 'あとで測る', run: (said = 'あとで測る') => skip('weight', said, say('weightLater')) },
        { label: '今日は測らない', run: (said = '今日は測らない') => answerNo('weight', 'skipped', said, say('weightNone')) }
      ];
    }
    if (step.type === 'ask' && step.q === 'exercise') {
      return [
        { label: 'した', main: true, run: (said = 'した') => askExercise([me(said)]) },
        { label: 'これからする', run: (said = 'これからする') => skip('exercise', said, say('exerciseLater')) },
        { label: '今日はしていない', run: (said = '今日はしていない') => answerNo('exercise', 'none', said, say('exerciseNone')) }
      ];
    }
    if (step.type === 'ask') {
      const saved = savedMealsFor(step.q).map(({ meal, isLikely }) => ({
        key: meal.id,
        label: `記録済み：${meal.menu_name}`,
        sub: `${meal.meal_time || ''} これが${slotLabel(step.q)}`,
        main: isLikely,
        run: () => assignMeal(step.q, meal)
      }));
      return [
        ...saved.filter((o) => o.main),
        { label: '食べた', main: !saved.some((o) => o.main), run: (said = '食べた') => askMeal(step.q, [me(said)]) },
        ...saved.filter((o) => !o.main),
        { label: 'まだ', run: (said = 'まだ') => skip(step.q, said, say('mealLater')) },
        { label: '食べない', run: (said = '食べない') => answerNo(step.q, 'none', said, say('mealNone')) }
      ];
    }
    if (step.type === 'check') {
      return [
        { label: 'はい', main: true, run: (said = 'はい') => step.onYes(said) },
        { label: 'ちがう', run: (said = 'ちがう') => step.onNo(said) },
        cancelOption
      ];
    }
    if (step.type === 'slot') {
      return [
        ...[...Object.keys(MEAL_SLOTS), 'snack'].map((s) => ({ label: slotLabel(s), run: () => chooseSlot(s, slotLabel(s)) })),
        cancelOption
      ];
    }
    if (step.type === 'meal') {
      const frequent = getFrequentMeals(3);
      const names = new Set(frequent.map((m) => m.menu_name));
      const presets = MEAL_PRESETS.filter((p) => !names.has(p.name)).slice(0, step.more ? MEAL_PRESETS.length : Math.max(0, 4 - frequent.length));
      return [
        ...frequent.map((m) => ({ label: m.menu_name, sub: `約${m.calories || 0}kcal`, run: () => saveMeal(step.slot, { ...m, calories: m.calories || 0, entry_method: 'chat_repeat', note: '' }, m.menu_name) })),
        ...presets.map((p) => ({ label: p.name, sub: `約${p.cal}kcal`, run: () => saveMeal(step.slot, {
          menu_name: p.name,
          calories: p.cal,
          protein_level: p.p,
          carbs_level: p.c,
          fat_level: p.f,
          ...estimateFromLevels({ protein: p.p, fat: p.f, carbs: p.c }),
          entry_method: 'chat_preset'
        }, p.name) })),
        ...(step.more ? [] : [{ label: 'ほかのメニュー', run: () => setStep({ ...step, more: true }) }]),
        { label: '量だけ答える', run: () => askAmount(step.slot, MEAL_SLOTS[step.slot] ? MEAL_SLOTS[step.slot].timeLabel : '間食') },
        { label: '答えない', run: () => {
          if (MEAL_SLOTS[step.slot] && !hasMealInSlot(step.slot)) answerNo(step.slot, 'no_detail', '答えない', say('noDetail'));
          else advance([me('答えない'), bot(say('noDetail'))]);
        } }
      ];
    }
    if (step.type === 'amount') {
      return [...AMOUNTS.map((a) => ({ label: a.label, sub: `約${a.calories}kcal`, run: (said = a.label) => saveMeal(step.slot, {
        menu_name: step.name,
        calories: a.calories,
        protein_level: a.level,
        carbs_level: a.level,
        fat_level: a.level,
        ...estimateFromLevels({ protein: a.level, fat: a.level, carbs: a.level }),
        entry_method: 'chat_text'
      }, said) })), { label: 'ちがう食べ物', run: () => askMeal(step.slot, [me('ちがう食べ物')]) }, cancelOption];
    }
    if (step.type === 'estimate') {
      return [
        { label: 'これで記録', main: true, run: saveEstimate },
        { label: 'もっと少ない', run: (said = 'もっと少ない') => showEstimate(step.slot, step.analysis, step.factor * 0.8, [me(said)]) },
        { label: 'もっと多い', run: (said = 'もっと多い') => showEstimate(step.slot, step.analysis, step.factor * 1.2, [me(said)]) },
        { label: 'ちがう食べ物', run: (said = 'ちがう食べ物') => askMeal(step.slot, [me(said)]) },
        cancelOption
      ];
    }
    if (step.type === 'weight') {
      const base = Number(getLatestWeight().weight);
      return [
        ...[-0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6].map((d) => {
          const value = Math.round((base + d) * 10) / 10;
          return { label: `${value.toFixed(1)}kg`, sub: d === 0 ? '前回と同じ' : `${d > 0 ? '+' : '−'}${Math.abs(d)}`, run: () => saveWeight(value) };
        }),
        { label: 'ほかの値', run: () => { setPickedWeight(base.toFixed(1)); setStep({ type: 'weightOther' }); } },
        cancelOption
      ];
    }
    if (step.type === 'weightOther') return [cancelOption];
    if (step.type === 'exercise') {
      const session = getLastWorkoutSession();
      return [
        ...(session ? [{
          label: '前回と同じ',
          sub: `${session.items[0].menu_name}${session.items.length > 1 ? ` ほか${session.items.length - 1}種目` : ''}`,
          main: true,
          run: () => saveExercise(session.items, 'chat_repeat', '前回と同じ', `前回と同じ運動（${session.items.length}種目）`)
        }] : []),
        ...EXERCISES.map((x) => ({ label: x.label, run: () => askMinutes(x) })),
        cancelOption
      ];
    }
    if (step.type === 'minutes') {
      return [...[10, 20, 30, 45, 60, 90].map((m) => ({ label: `${m}分`, run: () => saveMinutes(step.exercise, m, `${m}分`) })), cancelOption];
    }
    if (step.type === 'idle') {
      return [
        ...(new Date().getHours() >= 20 ? [{ label: '今日のことを話す', main: true, run: () => {
          push(me('今日のことを話す'), ask(say('askReview')));
          setStep({ type: 'ask', q: 'review' });
        } }] : []),
        { label: '食事を記録', run: askSlot },
        { label: '運動を記録', run: () => askExercise([me('運動を記録')]) },
        { label: '体重を記録', run: () => {
          push(me('体重を記録'), ask(say('whatWeight')));
          setPickedWeight('');
          setStep({ type: getLatestWeight() ? 'weight' : 'weightOther' });
        } }
      ];
    }
    return [];
  };

  const startExercise = ({ preset, name, minutes }, said) => {
    const exercise = EXERCISES.find((x) => x.label === preset) || { label: name, name, type: 'home' };
    if (!minutes) {
      askMinutes(exercise, said);
      return;
    }
    push(me(said), ask(`「${exercise.label}」${minutes}分で記録していい？`));
    setStep({ type: 'check', onYes: (t) => saveMinutes(exercise, minutes, t), onNo: (t) => askExercise([me(t)]) });
  };

  const answerFood = (slot, name, said) => {
    const same = MEAL_SLOTS[slot] ? savedMealsFor(slot).find(({ meal }) => meal.menu_name === name) : null;
    if (!same) {
      askAmount(slot, name, said);
      return;
    }
    push(me(said), ask(`${same.meal.meal_time ? `${same.meal.meal_time}に` : 'さっき'}記録した「${name}」のこと？`));
    setStep({ type: 'check', slot, onYes: (t) => assignMeal(slot, same.meal, t), onNo: (t) => askAmount(slot, name, t) });
  };

  const answerWeight = (value, said) => {
    const latest = getLatestWeight();
    if (!latest || Math.abs(value - Number(latest.weight)) < 5) {
      saveWeight(value, said);
      return;
    }
    push(me(said), ask(`${value.toFixed(1)}kgで合ってる？`), note(`前回は${Number(latest.weight).toFixed(1)}kgです`, true));
    setStep({ type: 'check', slot: 'weight', onYes: (t) => saveWeight(value, t), onNo: (t) => {
      push(me(t), ask(say('whatWeight')));
      setStep({ type: 'weight' });
    } });
  };

  const handleText = (value) => {
    const read = readChatText(value, step);
    const press = (label) => {
      const option = getOptions().find((o) => o.label === label);
      if (option) option.run(value);
      return Boolean(option);
    };
    if (read.type === 'crisis') {
      push(me(value), makeMessage('help', 'この返事は自動なので、人には届いていません。つらいときは、身近な人や、次の窓口に話してください。', { open: true }));
    } else if (read.type === 'care') {
      push(me(value), ask(say('care')));
    } else if (step.type === 'aiConsent') {
      if (read.type === 'no' || /使わない|話さない|いらない|いいえ|やめ/.test(value)) press('AIを使わない');
      else if (/^(はい|うん|話す|AIと話す)$/.test(value)) press('AIと話す');
      else push(me(value), ask(say('unknown')));
    } else if (step.type === 'aiTalk') {
      if (/^(今日はここまで|ここまで|終わり|おわり|おやすみ|やめる|もう寝る)[。！!]*$/.test(value)) press('今日はここまで');
      else sayToAi(value);
    } else if (step.type === 'plan') {
      const plan = readPlan(value);
      if (plan) answerPlan(plan, value);
      else push(me(value), ask(say('planAgain')));
    } else if (step.q === 'review' && readMood(value)) {
      answerMood(MOODS.find((m) => m.id === readMood(value)), value);
    } else if (step.q === 'review' && ['yes', 'no', 'later', 'unknown', 'talk', 'otherDay'].includes(read.type)) {
      if (read.type === 'later') press('あとで話す');
      else push(me(value), ask(say('reviewAgain')));
    } else if (read.type === 'otherDay') {
      push(me(value), ask(say('otherDay')));
    } else if (read.type === 'oneByOne') {
      push(me(value), ask(say('oneByOne')));
    } else if (read.type === 'already') {
      push(me(value), ask(say(getOptions().some((o) => o.key) ? 'pickSaved' : 'unknown')));
    } else if (read.type === 'talk') {
      push(me(value), ...(step.type === 'ask' ? [bot(say('talk')), ask(questionText(step.q))] : [ask(say('talk'))]));
    } else if (read.type === 'cancel') cancel(value);
    else if (read.type === 'weight') answerWeight(read.value, value);
    else if (read.type === 'minutes') saveMinutes(step.exercise, read.minutes, value);
    else if (read.type === 'amount') press(read.label);
    else if (step.type === 'check' && read.type === 'yes') step.onYes(value);
    else if (step.type === 'check' && read.type === 'no') step.onNo(value);
    else if (read.type === 'slot') chooseSlot(read.slot, value);
    else if (read.type === 'less') press('もっと少ない');
    else if (read.type === 'more') press('もっと多い');
    else if (read.type === 'wrong') press('ちがう食べ物');
    else if (read.type === 'later') press({ weight: 'あとで測る', exercise: 'これからする' }[step.q] || 'まだ');
    else if (read.type === 'no') press({ weight: '今日は測らない', exercise: '今日はしていない' }[step.q] || '食べない');
    else if (read.type === 'yes') press(step.type === 'estimate' ? 'これで記録' : { weight: '測った', exercise: 'した' }[step.q] || '食べた');
    else if (read.type === 'exercise') startExercise(read, value);
    else if (read.type === 'yesExercise') askExercise([me(value)]);
    else if (read.type === 'food' && read.slot) answerFood(read.slot, read.name, value);
    else if (read.type === 'food') {
      push(me(value), ask('いつのごはん？'));
      setStep({ type: 'slot', name: read.name });
    } else push(me(value), ask(say('unknown')));
  };

  const handleSend = (e) => {
    e.preventDefault();
    const value = text.trim();
    if (!value || step.type === 'busy' || isTyping) return;
    guarded(() => {
      setText('');
      handleText(value);
    })();
  };

  const options = isTyping ? [] : getOptions();

  const handleClear = () => {
    if (step.type === 'busy' || !window.confirm('この端末の会話を消します。食事・運動・体重の記録、選んだ気分や明日の目標、AIに送った内容は消えません。会話を消しますか？')) return;
    clearChat();
    setIsSheetOpen(false);
    restart();
  };

  const undoButton = (m) => undoable && undoable.id === m.id && step.type !== 'busy' && !isTyping && (
    <button type="button" onClick={guarded(handleUndo)} className="block mt-2.5 text-[11px] font-bold text-slate-600 bg-white border border-slate-200 rounded-xl px-3 py-2 cursor-pointer">
      取り消す
    </button>
  );

  const renderMessage = (m, previous) => {
    if (m.from === 'help') {
      return (
        <div key={m.id} role="alert" className="bg-white border-2 border-blue-300 rounded-2xl p-3.5 space-y-2.5 text-sm leading-relaxed text-slate-800">
          <p>{m.text}</p>
          <a href="tel:0120279338" className="block text-center rounded-xl bg-blue-600 text-white font-bold px-3.5 py-2.5">よりそいホットライン 0120-279-338</a>
          <p className="text-xs text-slate-600">フリーダイヤルです。福島県からは <a href="tel:0120279226" className="font-bold underline">0120-279-226</a> です。今すぐ危ないときは、<a href="tel:119" className="font-bold underline">119</a> に電話してください。</p>
        </div>
      );
    }
    if (m.from === 'note') {
      return (
        <div key={m.id} className="ml-10 mr-3.5 text-[11px] leading-relaxed text-slate-600 break-words whitespace-pre-line">
          {m.text}
          {undoButton(m)}
        </div>
      );
    }
    const isMe = m.from === 'me';
    const isFirst = !previous || previous.from !== m.from || previous.day !== m.day;
    return (
      <div key={m.id} className={`flex items-end gap-2.5 ${isMe ? 'justify-end' : 'justify-start'} ${isFirst ? 'pt-2' : ''}`}>
        {!isMe && <span className="w-8 shrink-0 self-start">{isFirst && <RobotIcon />}</span>}
        {isMe && m.time && <span className="text-[10px] text-slate-500 shrink-0">{m.time}</span>}
        <div className={`max-w-[72%] rounded-2xl px-3.5 py-2.5 text-[15px] leading-relaxed break-words ${isMe ? 'bg-blue-600 text-white' : 'bg-white text-slate-800 shadow-sm'} ${isFirst ? (isMe ? 'rounded-tr-sm' : 'rounded-tl-sm') : ''}`}>
          {m.image && <img src={m.image} alt="載せた写真" onLoad={scrollToEnd} className="w-48 max-w-full max-h-60 object-cover rounded-xl mb-2" />}
          {m.text}
          {undoButton(m)}
        </div>
        {!isMe && m.time && <span className="text-[10px] text-slate-500 shrink-0">{m.ai && <span className="block font-bold text-blue-700">AI</span>}{m.time}</span>}
      </div>
    );
  };

  const dayChip = (label) => (
    <div className="flex justify-center py-2">
      <span className="text-[10px] font-bold text-slate-600 bg-slate-200 rounded-full px-3 py-1">{label}</span>
    </div>
  );

  const visible = log.slice(0, shown);

  return (
    <main
      style={keyboard ? { position: 'absolute', left: 0, right: 0, top: keyboard.top, height: keyboard.height, zIndex: 30 } : undefined}
      className="flex-1 min-h-0 flex flex-col bg-slate-100 overflow-hidden"
    >
      <header className={`bg-white border-b border-slate-200 px-2 pb-2 flex items-center gap-2.5 shrink-0 ${keyboard ? 'pt-2' : 'safe-top-mobile'}`}>
        <button type="button" aria-label="ホームに戻る" onClick={onBack} className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-700 cursor-pointer active:bg-slate-100">
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M15 19l-7-7 7-7" /></svg>
        </button>
        <RobotIcon />
        <div className="flex-1 min-w-0">
          <h1 className="text-[15px] font-extrabold text-slate-900 leading-tight">らく</h1>
          <p className="text-[10px] text-slate-500 truncate">人ではなく、自動の返事です</p>
        </div>
        <button type="button" aria-label="チャットの設定" onClick={() => setIsSheetOpen(true)} className="h-11 px-3 rounded-xl text-xs font-bold text-blue-700 cursor-pointer active:bg-slate-100">設定</button>
        <button type="button" aria-label="メニューを開く" onClick={onOpenMenu} className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-700 cursor-pointer active:bg-slate-100">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M4 7h16M4 12h16M4 17h16" /></svg>
        </button>
      </header>

      <div ref={scrollerRef} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-3.5 py-2.5 flex flex-col">
        <div className="mt-auto space-y-1.5" role="log" aria-live="polite">
          {past.map((m, i) => (
            <React.Fragment key={m.id}>
              {(i === 0 || past[i - 1].day !== m.day) && dayChip(dayLabel(m.day))}
              {renderMessage(m, past[i - 1])}
            </React.Fragment>
          ))}
          {dayChip('今日')}
          {visible.map((m, i) => renderMessage(m, visible[i - 1]))}
          {(isTyping || step.type === 'busy') && (
            <div role="status" aria-label={isTyping ? '入力中' : undefined} className="flex items-end gap-2.5 pt-2">
              <RobotIcon />
              <span className="bg-white shadow-sm rounded-2xl px-3.5 py-3.5 flex items-center gap-2.5">
                {[0, 150, 300].map((d) => <span key={d} style={{ animationDelay: `${d}ms` }} className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" />)}
              </span>
              {!isTyping && <span className="text-[11px] text-slate-600">{step.label}</span>}
            </div>
          )}
        </div>
      </div>

      {!isTyping && step.type === 'weightOther' && (
        <div className="shrink-0 px-3.5 pb-2.5 flex items-center gap-2.5">
          <WeightSelect value={pickedWeight} onChange={setPickedWeight} label="体重" />
          <button type="button" disabled={!pickedWeight} onClick={guarded(() => saveWeight(parseFloat(pickedWeight)))} className="shrink-0 px-3.5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer disabled:opacity-40">記録</button>
        </div>
      )}
      {options.length > 0 && (
        <div role="group" aria-label="答えを選ぶ" className={`shrink-0 px-3.5 pb-2.5 flex flex-wrap justify-end gap-2.5 overflow-y-auto ${keyboard ? 'max-h-24' : 'max-h-44'}`}>
          {options.map((o) => (
            <button
              key={o.key || o.label}
              type="button"
              onClick={guarded(() => o.run())}
              className={`max-w-full min-h-[40px] px-3.5 py-1.5 rounded-full border text-[13px] font-bold cursor-pointer active:scale-95 transition-transform ${o.main ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-blue-300 text-blue-700'}`}
            >
              <span className="block truncate leading-tight">{o.label}</span>
              {o.sub && <span className={`block text-[10px] leading-tight truncate ${o.main ? 'text-blue-100' : 'text-slate-500'}`}>{o.sub}</span>}
            </button>
          ))}
        </div>
      )}

      <div className={`shrink-0 bg-white border-t border-slate-200 px-2 pt-2 ${keyboard ? 'pb-2' : 'safe-bottom-mobile'}`}>
        <form onSubmit={handleSend} className="flex items-center gap-2.5">
          <button type="button" aria-label="写真を載せる" disabled={step.type === 'busy' || isTyping} onClick={guarded(() => fileRef.current && fileRef.current.click())} className="shrink-0 w-11 h-11 rounded-full text-slate-600 flex items-center justify-center cursor-pointer active:bg-slate-100 disabled:opacity-40">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M3 9a2 2 0 012-2h1.5l1.2-1.8A2 2 0 019.4 4.3h5.2a2 2 0 011.7.9L17.5 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" /><circle cx="12" cy="13" r="3.5" strokeWidth="1.8" /></svg>
          </button>
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={step.type === 'aiTalk' ? 200 : 60}
            enterKeyHint="send"
            autoComplete="off"
            aria-label="文字で答える"
            placeholder="メッセージ"
            className="flex-1 min-w-0 h-11 bg-slate-100 border border-slate-200 rounded-full px-4 text-base text-slate-900 focus:outline-none focus:border-blue-500"
          />
          <button type="submit" aria-label="送る" onMouseDown={(e) => e.preventDefault()} disabled={!text.trim() || step.type === 'busy' || isTyping} className="shrink-0 w-11 h-11 rounded-full bg-blue-600 text-white flex items-center justify-center cursor-pointer disabled:bg-slate-300">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 19V5m0 0l-6 6m6-6l6 6" /></svg>
          </button>
        </form>
        <p className="px-2 pt-1.5 text-[10px] leading-snug text-slate-500">
          {step.type === 'aiTalk' ? '会話はGoogleのGeminiに送られます。人に知られたくないことは書かないでください。ここで話したことは、食事や運動の記録にはなりません。' : step.q === 'review' || step.type === 'plan' ? `選んだ気分と明日の目標は、アカウントで使っている場合、研究用のサーバーに保存され、研究の担当者が見ることがあります。${step.q === 'review' && hasKey && isAiAllowed ? '気分を答えると、今日の記録のまとめと一緒に、GoogleのGeminiへ送ります。' : ''}` : hasKey ? '写真は、いつの食事か分かるとすぐにGoogleのGeminiへ送ります。顔や、人に知られたくないものは写さないでください。' : '会話の文は、この端末の中に保存します。'}
          <button type="button" onClick={() => setIsSheetOpen(true)} className="font-bold text-blue-700 underline cursor-pointer">くわしく</button>
        </p>
        <input ref={fileRef} type="file" accept="image/*" onChange={handlePhoto} className="hidden" />
      </div>

      {isSheetOpen && (
        <div className="absolute inset-0 z-40 flex flex-col justify-end overflow-hidden" role="dialog" aria-modal="true" aria-label="チャットの設定">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setIsSheetOpen(false)} />
          <div className="relative bg-white rounded-t-2xl p-3.5 safe-bottom-mobile space-y-3 max-h-[85%] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-slate-900">チャットの設定</h2>
              <button type="button" aria-label="閉じる" onClick={() => setIsSheetOpen(false)} className="w-11 h-11 rounded-xl bg-slate-100 text-slate-600 font-bold cursor-pointer">✕</button>
            </div>
            <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5 flex items-center justify-between gap-2.5">
              <span className="text-xs font-extrabold text-slate-800">話し方</span>
              <div className="flex items-center gap-2.5" role="group" aria-label="話し方">
                {TONES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={tone === t.id}
                    disabled={step.type === 'busy'}
                    onClick={guarded(() => {
                      changeTone(t.id);
                      setIsSheetOpen(false);
                    })}
                    className={`px-4 py-2.5 rounded-xl border text-xs font-bold cursor-pointer disabled:opacity-40 ${tone === t.id ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-200 text-slate-600'}`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            {hasKey && (
              <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5 flex items-center justify-between gap-2.5">
                <span className="text-xs font-extrabold text-slate-800">ふり返りでAIと話す</span>
                <button type="button" role="switch" aria-checked={isAiAllowed} aria-label="ふり返りでAIと話す" disabled={step.type === 'busy'} onClick={() => {
                  if (isAiAllowed) setAiAllowed(false);
                  else if (window.confirm(`オンにすると、${AI_SENDS}`)) setAiAllowed(true);
                }} className={`w-12 h-7 rounded-full p-0.5 shrink-0 transition-colors cursor-pointer disabled:opacity-50 ${isAiAllowed ? 'bg-blue-600' : 'bg-slate-300'}`}>
                  <span className={`block w-6 h-6 rounded-full bg-white shadow-sm transition-transform ${isAiAllowed ? 'translate-x-5' : ''}`} />
                </button>
              </div>
            )}
            <NotificationSettings user={user} />
            <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5 space-y-2.5 text-[11px] leading-relaxed text-slate-600">
              <p>返事は、決まった文か、AIが自動で作った文です（AIの返事には「AI」と付きます）。人が返事をしているのではないので、相談の窓口ではありません。</p>
              <p>1日のふり返りでは、AIと話せます。メニューの「AI（Gemini）の設定」が必要です。オンにすると、{AI_SENDS}</p>
              <p>会話の文は、前の日の分もこの端末の中に残り、研究用のサーバーには送りません。人に見られたくないときは、下のボタンで消してください。食べ物や運動の名前として記録したものと、1日のふり返りで選んだ気分や明日の目標は、アカウントで使っている場合、研究用のサーバーに保存され、研究の担当者が見ることがあります。</p>
              <p>AIの設定をしているときは、写真は、いつの食事か分かると、確認なしですぐにGoogleのGeminiへ送り、カロリーなどを推定します。無料のキーでは、Googleの人が見ることがあります。</p>
            </div>
            <button type="button" disabled={step.type === 'busy'} onClick={handleClear} className="w-full py-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold cursor-pointer disabled:opacity-40">この端末の会話を消す</button>
          </div>
        </div>
      )}
    </main>
  );
}
