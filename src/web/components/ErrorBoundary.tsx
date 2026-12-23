import { Component, type ErrorInfo, type ReactNode } from 'react';

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('UI error', error, info.componentStack); }
  reset = () => {
    try { localStorage.removeItem('fearless-ledger:setup:v1'); localStorage.removeItem('fearless-ledger:ledger:v1'); } catch { /* ignore */ }
    this.setState({ error: null });
    location.hash = '#/';
  };
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto mt-24 max-w-xl rounded-xl border border-red-500/40 bg-red-500/10 p-6 text-sm text-red-100" role="alert">
        <h1 className="text-lg font-semibold">Something went wrong in the interface</h1>
        <p className="mt-2 text-red-200">{this.state.error.message}</p>
        <button onClick={this.reset} className="mt-4 rounded-lg bg-red-500/20 px-4 py-2 font-semibold ring-1 ring-red-400/50 hover:bg-red-500/30">Reset app state</button>
      </div>
    );
  }
}
