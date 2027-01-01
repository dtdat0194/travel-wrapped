import { Plus } from 'lucide-react';

export function Colors({ label, value, options, onChange }: { label: string; value?: string; options: string[]; onChange: (c: string) => void }) {
  const custom = !!value && !options.includes(value.toUpperCase());
  return (
    <div className="colors" role="group" aria-label={label}>
      {options.map((c) => <button key={c} aria-label={`Color ${c}`} aria-pressed={value?.toUpperCase() === c} style={{ '--c': c } as React.CSSProperties} onClick={() => onChange(c)} />)}
      <label data-on={custom || undefined} style={{ '--c': custom ? value : '#fff' } as React.CSSProperties} title="Custom color">
        {!custom && <Plus size={16} strokeWidth={1.75} aria-hidden />}
        <input type="color" aria-label="Custom color" value={value ?? '#FFFFFF'} onChange={(e) => onChange(e.target.value.toUpperCase())} />
      </label>
    </div>
  );
}
