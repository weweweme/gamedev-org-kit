import { inputClass } from "../fields";

/** Whole-number amount field with thousands separators; empty means "not set". */
export function MoneyInput({
  value,
  onChange,
  placeholder,
  label,
  className = "",
}: {
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  placeholder?: string;
  label: string;
  className?: string;
}) {
  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={label}
      value={value === undefined ? "" : value.toLocaleString("en-US")}
      placeholder={placeholder}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, "").slice(0, 15);
        onChange(digits ? Number(digits) : undefined);
      }}
      className={`${className ? inputClass.replace("w-full ", "") : inputClass} min-w-0 text-right tabular-nums ${className}`}
    />
  );
}
