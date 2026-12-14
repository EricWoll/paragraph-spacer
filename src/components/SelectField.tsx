import { useId } from "react";
import { Select } from "@/components/ui/select/select.components";

export interface Option<T extends string> {
  value: T;
  label: string;
}

interface Props<T extends string> {
  label: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  className?: string;
}

const item =
  "flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-sm outline-none select-none " +
  "data-active:bg-indigo-50 data-active:text-indigo-900 dark:data-active:bg-slate-800 dark:data-active:text-white " +
  "data-[selected=true]:font-semibold after:text-indigo-600 data-[selected=true]:after:content-['✓'] dark:after:text-indigo-400";

/** A labelled dropdown built on the Nodara Select. */
export function SelectField<T extends string>({ label, value, options, onChange, className }: Props<T>) {
  const labelId = useId();
  return (
    <div className={className}>
      <span id={labelId} className="mb-1.5 block text-xs font-medium tracking-wide text-slate-500 uppercase dark:text-slate-400">
        {label}
      </span>
      <Select options={options} value={value} onValueChange={(next) => onChange(next as T)}>
        <Select.Trigger
          aria-labelledby={labelId}
          className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-sm shadow-sm transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
        />
        <Select.Content className="rounded-xl border border-slate-200 bg-white p-1 text-slate-900 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          {options.map((option) => (
            <Select.Item key={option.value} value={option.value} className={item} />
          ))}
        </Select.Content>
      </Select>
    </div>
  );
}
