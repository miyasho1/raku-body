import { askGeminiJson } from './geminiAnalyzer';
import { getUserStorageData, setUserStorageData } from './authService';

export const AI_MAX_TURNS = 8;

const UNSAFE_REPLY = /(断食|絶食|食事を抜|ごはんを抜|食べないほうが|食べない方が|食べなければ|下剤|吐け|罰|デブ)/;

export const isAiTalkAllowed = () => getUserStorageData('chat_ai_ok', false) === true;
export const allowAiTalk = (allowed) => setUserStorageData('chat_ai_ok', allowed);

const TONE_TEXT = {
  friend: '仲のいい友達のような、くだけた明るい話し方',
  partner: '思いやりのある恋人のような、やさしく落ち着いた話し方'
};

export async function replyWithAi({ tone, moodLabel, goal, summary, turns, isLast }) {
  const talk = turns.map((t) => `${t.from === 'me' ? '相手' : 'あなた'}：${t.text}`).join('\n');
  const result = await askGeminiJson(`あなたは、体づくりと習慣づくりを応援するアプリの会話相手「らく」です。相手と今日1日をふり返っています。
話し方：${TONE_TEXT[tone] || TONE_TEXT.friend}。日本語で、1〜3文、100文字くらいまで。

【今日の記録】
${summary}
相手の目標：${goal}
今日の気分：${moodLabel}

【守ること】
- 相手の話をまず受け止める。質問は多くて1つ。食事・運動・体調・気分・明日のことを、自然に聞く
- 記録にない数字や出来事を作らない。「記録なし」は、していないという意味ではない
- 食事を減らす・抜くことや、急な減量をすすめない。体型や体重をほめたり、けなしたりしない
- 病気の診断や、薬・治療の話をしない。体調が悪そうなら、休むことや医療機関への相談をすすめる
- 性的な表現、束縛、嫉妬、依存をうながす表現をしない。自分を本物の恋人や友達だと言わない。「ずっと一緒にいる」などの約束をしない。さみしがらない。身近な人とのつながりを大切にする
- 答えなかったことや、アプリを開かなかったことを責めない
- 記録の保存はできないので、「記録したよ」と言わない
- 人間のふりをしない。聞かれたら、AIだと答える
- 相手が、死にたい気持ち、自分を傷つけること、食べることの強い悩み、暴力などの深刻な悩みを話したときは、support を true にする
${isLast ? '- これが最後の返事。質問はせず、今日の会話をやさしくしめくくる。suggestions は空にする' : '- suggestions には、相手がそのまま押して返せる短い返事を2〜3個入れる（それぞれ12文字まで）'}

【ここまでの会話】
${talk}

次のJSONだけを返す：{"reply": "返事", "suggestions": ["短い返事"], "support": false}`);
  if (!result) return null;
  const support = result.support === true;
  const written = typeof result.reply === 'string' ? result.reply.trim().slice(0, 300) : '';
  const reply = UNSAFE_REPLY.test(written) ? '' : written;
  if (!reply) return support ? { reply: '', suggestions: [], support } : null;
  const suggestions = Array.isArray(result.suggestions)
    ? [...new Set(result.suggestions.filter((s) => typeof s === 'string').map((s) => s.trim()).filter((s) => s && s.length <= 20 && s !== '今日はここまで'))].slice(0, 3)
    : [];
  return { reply, suggestions: isLast ? [] : suggestions, support };
}
