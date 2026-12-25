import React, { useEffect, useState } from 'react';
import { disablePush, enablePush, getPushStatus } from '../utils/pushNotify';

const GUIDE = {
  account: '通知を使うには、アカウントでのログインが必要です（お試しでは使えません）。ログアウトしたあとは、もう一度オンにしてください。',
  install: 'iPhoneでは、先に「ホーム画面に追加」が必要です。Safariでこのアプリを開き、共有ボタン（□に↑）→「ホーム画面に追加」を押します。そのあと、ホーム画面のアイコンから開いて、もう一度ここで設定してください（iOS 16.4以降）。',
  unsupported: 'この端末やブラウザでは、通知を使えません。',
  denied: '通知が止められています。端末の設定でらくボディの通知を許可してから、もう一度開いてください。',
  server: '通知の設定ができませんでした。電波を確認して、少し待ってからもう一度試してください。',
  dismissed: '通知はまだ許可されていません。もう一度押すと設定できます。'
};

export default function NotificationSettings({ user }) {
  const [status, setStatus] = useState('loading');
  const [message, setMessage] = useState('');
  const [isWorking, setIsWorking] = useState(false);

  useEffect(() => {
    let isActive = true;
    getPushStatus(user).then((s) => isActive && setStatus(s));
    return () => {
      isActive = false;
    };
  }, [user]);

  const handleToggle = async () => {
    if (isWorking) return;
    setIsWorking(true);
    setMessage('');
    if (status === 'on') {
      await disablePush();
      setStatus(await getPushStatus(user));
    } else {
      const result = await enablePush();
      if (result.ok) setStatus('on');
      else if (result.reason === 'denied') setStatus('denied');
      else setMessage(GUIDE[result.reason]);
    }
    setIsWorking(false);
  };

  const canToggle = status === 'on' || status === 'off';

  return (
    <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200/80 space-y-2.5">
      <div className="flex items-center justify-between gap-2.5">
        <span className="text-xs font-extrabold text-slate-800">チャットの通知</span>
        {canToggle && (
          <button
            type="button"
            role="switch"
            aria-checked={status === 'on'}
            aria-label="チャットの通知"
            disabled={isWorking}
            onClick={handleToggle}
            className={`w-12 h-7 rounded-full p-0.5 shrink-0 transition-colors cursor-pointer disabled:opacity-50 ${status === 'on' ? 'bg-blue-600' : 'bg-slate-300'}`}
          >
            <span className={`block w-6 h-6 rounded-full bg-white shadow-sm transition-transform ${status === 'on' ? 'translate-x-5' : ''}`} />
          </button>
        )}
      </div>
      <p className="text-[11px] text-slate-600 leading-relaxed">
        朝ごはん（8時〜9時半）、昼ごはん（12時半〜14時）、夜ごはん（18時半〜20時）、1日のふり返り（21時〜22時）の、多くて1日4回届きます。時刻は毎日変わり、40分ほど遅れることもあります。チャットで答えた分は届きません（「かんたん記録」などで記録した食事は、届くことがあります）。文はロック画面に出ることがあります。オンにすると、通知の送り先と送った日時を、研究用のサーバーに保存します。
      </p>
      {GUIDE[status] && <p className="text-[11px] font-bold text-slate-700 leading-relaxed">{GUIDE[status]}</p>}
      {message && <p role="alert" className="text-[11px] font-bold text-rose-700 leading-relaxed">{message}</p>}
    </div>
  );
}
