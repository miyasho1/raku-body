import React from 'react';

const buildOptions = (min, max, step) => {
  const count = Math.round((max - min) / step);
  return Array.from({ length: count + 1 }, (_, i) => String(Math.round((min + i * step) * 10) / 10));
};

const selectClass = 'w-full min-w-0 bg-white border border-slate-200 rounded-xl px-2 py-1.5 text-base font-black text-slate-900 tabular-nums focus:outline-none focus:border-blue-500 cursor-pointer';

export default function NumberSelect({ value, onChange, min, max, step = 1, startAt, label }) {
  const options = buildOptions(min, max, step);
  const current = value === '' || value === null || value === undefined ? '' : String(parseFloat(value));
  if (current && !options.includes(current)) {
    options.push(current);
    options.sort((a, b) => parseFloat(a) - parseFloat(b));
  }
  const startIdx = Math.max(0, options.findIndex((o) => parseFloat(o) >= startAt));
  const toOption = (o) => <option key={o} value={o}>{o}</option>;

  return (
    <select aria-label={label} value={current} onChange={(e) => onChange(e.target.value)} className={selectClass}>
      {current ? options.map(toOption) : [
        ...options.slice(0, startIdx).map(toOption),
        <option key="empty" value="" disabled>選ぶ</option>,
        ...options.slice(startIdx).map(toOption)
      ]}
    </select>
  );
}

export function WeightSelect({ value, onChange, startAt = 60, label }) {
  const num = parseFloat(value);
  const has = Number.isFinite(num);
  const tenths = has ? Math.round(num * 10) : 0;
  const whole = has ? String(Math.floor(tenths / 10)) : '';
  const dec = has ? String(tenths % 10) : '0';
  return (
    <span className="flex items-center gap-2.5 w-full min-w-0">
      <NumberSelect value={whole} onChange={(v) => onChange(`${v}.${dec}`)} min={30} max={200} startAt={startAt} label={`${label}（整数）`} />
      <span className="text-base font-black text-slate-900">.</span>
      <select
        aria-label={`${label}（小数）`}
        value={dec}
        disabled={!has}
        onChange={(e) => onChange(`${whole}.${e.target.value}`)}
        className={`${selectClass} disabled:opacity-40`}
      >
        {Array.from({ length: 10 }, (_, i) => <option key={i} value={String(i)}>{i}</option>)}
      </select>
    </span>
  );
}

export function Stepper({ value, onChange, step, min, max, digits = 0, unit, label }) {
  const num = parseFloat(value) || 0;
  const move = (d) => onChange(Math.max(min, Math.min(max, num + d)).toFixed(digits));
  const btn = 'w-8 h-9 rounded-xl bg-white border border-slate-200 text-slate-700 text-base font-black shrink-0 cursor-pointer active:bg-slate-100';
  return (
    <span className="flex items-center justify-between gap-2.5 w-full min-w-0">
      <button type="button" aria-label={`${label}を減らす`} onClick={() => move(-step)} className={btn}>−</button>
      <span className="text-center min-w-0">
        <span className="text-sm font-black text-slate-900 tabular-nums block leading-tight">{digits ? num.toFixed(digits) : num.toLocaleString()}</span>
        <span className="text-[10px] font-bold text-slate-500 block leading-none">{unit}</span>
      </span>
      <button type="button" aria-label={`${label}を増やす`} onClick={() => move(step)} className={btn}>＋</button>
    </span>
  );
}
