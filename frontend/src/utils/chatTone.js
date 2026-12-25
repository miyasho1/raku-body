import { getUserStorageData, setUserStorageData } from './authService';
import { shareToneWithWorker } from './pushNotify';

export const TONES = [
  { id: 'friend', label: '友達' },
  { id: 'partner', label: '恋人' }
];

const LINES = {
  friend: {
    morning: ['おはよー！', 'おはよ！'],
    daytime: ['おつかれ！', 'やっほー！'],
    night: ['今日もおつかれ！', 'おつかれー！'],
    late: ['遅くまでおつかれ！'],
    askMeal: (label) => `${label}もう食べた？`,
    askWeight: '今日、体重測った？',
    askExercise: '今日なんか運動した？',
    whatMeal: ['何食べたの？', 'お、何食べた？'],
    wantPhoto: 'ごはんの写真あったら見せて！',
    howMuch: 'どれくらい食べた？',
    whatWeight: 'いくつだった？',
    whatExercise: 'お、何したの？',
    howLong: 'どれくらいやった？',
    gotMeal: ['お、いいね！', '教えてくれてありがと！'],
    gotSaved: 'あ、もう記録してくれてたんだね！',
    gotWeight: '測ってくれてありがと！',
    gotExercise: ['ナイス！おつかれ！', 'いいじゃん、おつかれ！'],
    waitPhoto: 'ありがと！ちょっと見せてね。',
    failPhoto: 'ごめん、うまく読み取れなかった！近いのを選ぶか、文字で教えて。',
    mealLater: 'OK！食べたら教えて。',
    mealNone: 'そっか、了解！',
    noDetail: 'OK、大丈夫！',
    weightLater: 'OK！次に開いたときに、また聞くね。',
    weightNone: 'OK！明日開いたときに、また聞くね。',
    exerciseLater: 'いいね！終わったら教えて。',
    exerciseNone: 'そっか！休む日も大事だよね。',
    undone: 'OK、取り消したよ。',
    canceled: 'OK！記録はしてないよ。',
    finish: '今聞きたいのはこれだけ！あとで開いてくれたら、続き聞くね。',
    finishNight: '今日はこれでOK！ゆっくり休んで。',
    askReview: 'ねえ、今日1日どうだった？',
    reviewGood: 'いいじゃん！聞けてうれしい！',
    reviewNormal: 'そっか！ふつうの日もいいよね。',
    reviewBad: 'そっか、そういう日もあるよね。話してくれてありがと。',
    reviewIntro: '今日のこと、まとめてみたよ！',
    reviewMove: '体も動かせたんだね。おつかれ！',
    reviewMeals: 'ごはんのこと、たくさん教えてくれてありがと！',
    reviewThanks: '今日も話してくれてありがと！',
    reviewAgain: 'そうなんだね！全体ではどうだった？下から選んでくれる？',
    planAgain: 'そっか！明日のことは、下から選んでくれる？',
    askPlan: '明日はなにか意識してみる？',
    gotPlan: (label) => `「${label}」ね、OK！明日また話そ！`,
    noPlan: 'OK！いつも通りでいこう！',
    reviewLater: 'OK！寝る前にでも、また聞かせて。',
    reviewNone: 'OK！ゆっくり休んで。',
    planReminder: (label) => `昨日「${label}」って言ってたよね。無理のない範囲でいこ！`,
    care: 'そっか。話してくれてありがとう。無理に答えなくて大丈夫だよ。',
    otherDay: 'ごめん、ここで記録できるのは今日の分だけなんだ！',
    oneByOne: 'いっぱいあるね！1つずつ教えて。',
    pickSaved: '記録してくれてたんだね！下の「記録済み」から選んで。',
    talk: ['うんうん、そっか！', 'そうなんだね！'],
    unknown: 'ごめん、ちょっと分からなかった！下から選んでくれる？',
    switched: 'OK、友達っぽく話すね！'
  },
  partner: {
    morning: ['おはよう。今日もよろしくね。', 'おはよう。'],
    daytime: ['おつかれさま。ひと息ついてね。', 'おつかれさま。'],
    night: ['今日も一日おつかれさま。', 'おかえり、おつかれさま。'],
    late: ['遅くまでおつかれさま。'],
    askMeal: (label) => `${label}はもう食べた？`,
    askWeight: '今日は体重、測った？',
    askExercise: '今日は体、動かした？',
    whatMeal: ['何食べたの？聞きたいな。', 'いいね、何食べたの？'],
    wantPhoto: 'ごはんの写真があったら見たいな。',
    howMuch: 'どのくらい食べたの？',
    whatWeight: '何kgだった？',
    whatExercise: 'いいね、何したの？',
    howLong: 'どのくらいやったの？',
    gotMeal: ['聞けてうれしい。ありがとう。', 'いいね。教えてくれてありがとう。'],
    gotSaved: 'もう記録してくれてたんだね。ありがとう。',
    gotWeight: '教えてくれてありがとう。',
    gotExercise: ['すごいね。おつかれさま。', 'がんばったね。おつかれさま。'],
    waitPhoto: '見せてくれてうれしい。ちょっと待ってね。',
    failPhoto: 'ごめんね、うまく読み取れなかった。近いのを選ぶか、文字で教えてくれる？',
    mealLater: 'わかった。食べたら教えてね。',
    mealNone: 'そっか。教えてくれてありがとう。',
    noDetail: '大丈夫だよ。',
    weightLater: 'わかった。次に開いたときに、また聞くね。',
    weightNone: 'わかった。明日開いたときに、また聞くね。',
    exerciseLater: '応援してるね。終わったら教えて。',
    exerciseNone: 'そっか。ゆっくりする日も大事だよ。',
    undone: 'わかった、取り消しておいたよ。',
    canceled: '大丈夫だよ。記録はしていないよ。',
    finish: 'またあとで開いてくれたら、続きを聞かせてね。',
    finishNight: '今日もおつかれさま。ゆっくり休んでね。',
    askReview: '今日はどんな1日だった？聞かせて。',
    reviewGood: 'よかった。聞けてうれしいな。',
    reviewNormal: 'そっか。いつも通りの日も大事だよね。',
    reviewBad: 'そっか、そういう日もあるよね。話してくれてありがとう。',
    reviewIntro: '今日のこと、まとめてみたよ。',
    reviewMove: '体も動かせたんだね。おつかれさま。',
    reviewMeals: 'ごはんのこと、たくさん教えてくれてありがとう。',
    reviewThanks: '今日も話してくれてありがとう。',
    reviewAgain: 'そうなんだね。全体ではどうだった？下から選んでくれる？',
    planAgain: 'そっか。明日のことは、下から選んでくれる？',
    askPlan: '明日はなにか意識してみる？',
    gotPlan: (label) => `「${label}」だね。明日また聞かせてね。`,
    noPlan: 'わかった。いつも通りで大丈夫だよ。',
    reviewLater: 'わかった。話したくなったら聞かせてね。',
    reviewNone: 'わかった。ゆっくり休んでね。',
    planReminder: (label) => `昨日「${label}」って言ってたね。無理のない範囲でね。`,
    care: 'そっか。話してくれてありがとう。今日は無理に答えなくて大丈夫だよ。',
    otherDay: 'ごめんね、ここでは今日の分だけ記録できるよ。',
    oneByOne: 'たくさんあるね。1つずつ教えてくれる？',
    pickSaved: '記録してくれてたんだね。下の「記録済み」から選んでくれる？',
    talk: ['うん、そっか。話してくれてありがとう。', 'そうなんだね。'],
    unknown: 'ごめんね、うまく分からなかった。下から選んでくれる？',
    switched: 'じゃあ、恋人っぽく話すね。'
  }
};

export function getTone() {
  const saved = getUserStorageData('chat_tone', 'friend');
  return LINES[saved] ? saved : 'friend';
}

export function setTone(id) {
  setUserStorageData('chat_tone', id);
  shareToneWithWorker(id);
}

export function say(key, ...args) {
  const line = LINES[getTone()][key];
  if (typeof line === 'function') return line(...args);
  if (Array.isArray(line)) return line[new Date().getDate() % line.length];
  return line;
}
