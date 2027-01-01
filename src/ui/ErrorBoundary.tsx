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
        <h1>Something went wrong</h1>
        <p>Your trip is still saved in this browser. Download a copy to be safe, then reload.</p>
        <div>
          <button className="btn btn-primary" onClick={() => location.reload()}>Reload page</button>
          <button className="btn" onClick={() => saveTripFile(useStore.getState().trip)}>Download trip file</button>
        </div>
      </main>
    );
  }
}
