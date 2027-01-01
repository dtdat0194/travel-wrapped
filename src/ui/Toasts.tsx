import { useEffect } from 'react';
import { X } from 'lucide-react';
import { useStore, type Toast } from '../store/store.ts';
import { ICON } from './kit.tsx';

function Item({ t }: { t: Toast }) {
  const dismiss = useStore((s) => s.dismissToast);
  useEffect(() => {
    const timer = setTimeout(() => dismiss(t.id), t.tone === 'error' ? 9000 : 5000);
    return () => clearTimeout(timer);
  }, [t, dismiss]);
  return (
    <div className="toast" data-tone={t.tone}>
      <span>{t.text}</span>
      {t.action && <button onClick={() => { t.action!.run(); dismiss(t.id); }}>{t.action.label}</button>}
      <button className="toast-x" aria-label="Đóng thông báo" onClick={() => dismiss(t.id)}><X {...ICON} size={16} /></button>
    </div>
  );
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return <div className="toasts" role="status" aria-live="polite">{toasts.map((t) => <Item key={t.id} t={t} />)}</div>;
}
