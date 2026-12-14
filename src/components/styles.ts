const base =
    'inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium whitespace-nowrap transition ' +
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 ' +
    'disabled:cursor-not-allowed disabled:opacity-40 active:scale-[0.98] motion-reduce:active:scale-100 ' +
    'enabled:hover:cursor-pointer';

export const btnPrimary = `${base} bg-indigo-600 text-white shadow-sm hover:bg-indigo-500 disabled:hover:bg-indigo-600`;

export const btnGhost =
    `${base} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 ` +
    'dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800';

export const surface =
    'rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900';

export const textarea =
    'block w-full resize-y rounded-xl border border-slate-300 bg-white p-4 font-mono text-sm leading-relaxed ' +
    'shadow-sm outline-none placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 ' +
    'dark:border-slate-700 dark:bg-slate-900 dark:placeholder:text-slate-500 ' +
    'h-[38dvh] min-h-52 md:h-[calc(100dvh-24rem)] md:min-h-80';
