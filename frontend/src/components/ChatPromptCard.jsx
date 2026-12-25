import React from 'react';
import { getPendingQuestions, greeting, shortQuestion } from '../utils/chatFlow';

export default function ChatPromptCard({ onOpen }) {
  const pending = getPendingQuestions();
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full text-left bg-blue-600 hover:bg-blue-700 rounded-2xl p-3.5 shadow-sm flex items-center gap-3 cursor-pointer"
    >
      <span className="relative w-11 h-11 rounded-xl bg-white flex items-center justify-center text-xl shrink-0">
        💬
        {pending.length > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center">{pending.length}</span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="text-xs font-extrabold text-white block leading-snug">
          {pending.length > 0 ? `${greeting()}${shortQuestion(pending[0])}` : 'チャットで記録する'}
        </span>
        <span className="text-[10px] text-blue-100 block mt-0.5">{pending.length > 0 ? '答えるだけで記録できます' : '今は聞くことがありません'}</span>
      </span>
      <span className="text-xs font-bold text-white shrink-0">{pending.length > 0 ? '答える ›' : '開く ›'}</span>
    </button>
  );
}
