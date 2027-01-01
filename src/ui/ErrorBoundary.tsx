import { Component, type ReactNode } from 'react';
import { useStore } from '../store/store.ts';
import { saveTripFile } from './format.ts';

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.error(error); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="crash">
        <h1>Trang gặp lỗi</h1>
        <p>Hành trình của bạn vẫn còn trong trình duyệt. Hãy tải một bản về máy cho chắc, rồi mở lại trang.</p>
        <div>
          <button className="btn btn-primary" onClick={() => location.reload()}>Mở lại trang</button>
          <button className="btn" onClick={() => saveTripFile(useStore.getState().trip)}>Tải tệp hành trình</button>
        </div>
      </main>
    );
  }
}
