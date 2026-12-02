import { useRef, type KeyboardEvent } from 'react';

export function Tabs<T extends string>({ value, items, onChange, label = 'Workspace sections' }: { value: T; items: { value: T; label: string }[]; onChange: (value: T) => void; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === 'ArrowRight' ? (index + 1) % items.length : event.key === 'ArrowLeft' ? (index - 1 + items.length) % items.length : event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault(); onChange(items[next].value); ref.current?.querySelectorAll('button')[next]?.focus();
  }
  return <div className="tabs" role="tablist" aria-label={label} ref={ref}>{items.map((item, index) => <button type="button" key={item.value} role="tab" aria-selected={item.value === value} tabIndex={item.value === value ? 0 : -1} onKeyDown={event => onKeyDown(event, index)} onClick={() => onChange(item.value)}>{item.label}</button>)}</div>;
}
