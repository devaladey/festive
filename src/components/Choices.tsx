"use client";

export function Choices<T extends { value: string; label: string; blurb?: string }>(props: {
  name: string; options: readonly T[]; value?: string; onPick: (v: string) => void;
}) {
  return (
    <div className="choices" role="radiogroup">
      {props.options.map((o) => (
        <label key={o.value} className={`choice ${props.value === o.value ? "on" : ""}`}>
          <input type="radio" name={props.name} value={o.value} checked={props.value === o.value} onChange={() => props.onPick(o.value)} />
          {o.label}
          {o.blurb && <small>{o.blurb}</small>}
        </label>
      ))}
    </div>
  );
}

/** Multi-select variant (checkboxes) for things like effects. */
export function MultiChoices<T extends { value: string; label: string }>(props: {
  name: string; options: readonly T[]; values: string[]; onChange: (v: string[]) => void;
}) {
  const toggle = (v: string) => props.onChange(props.values.includes(v) ? props.values.filter((x) => x !== v) : [...props.values, v]);
  return (
    <div className="choices">
      {props.options.map((o) => (
        <label key={o.value} className={`choice ${props.values.includes(o.value) ? "on" : ""}`}>
          <input type="checkbox" name={props.name} value={o.value} checked={props.values.includes(o.value)} onChange={() => toggle(o.value)} />
          {o.label}
        </label>
      ))}
    </div>
  );
}
