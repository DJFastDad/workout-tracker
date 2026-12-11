import { Component, type ReactNode } from 'react';

interface State {
  failed: boolean;
}

/** Keeps a rendering bug from leaving a blank screen. Your data is not touched. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="screen" role="alert">
        <h1>Something went wrong</h1>
        <p>Your data is safe on this device. Reload to try again.</p>
        <div className="actions">
          <button onClick={() => location.reload()}>Reload</button>
          <button
            onClick={() => {
              location.hash = '#/';
              location.reload();
            }}
          >
            Go to Train
          </button>
        </div>
      </section>
    );
  }
}
