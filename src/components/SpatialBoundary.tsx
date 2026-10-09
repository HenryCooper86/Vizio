import { Component, type ReactNode } from "react";
export class SpatialBoundary extends Component<
  { children: ReactNode; onExit: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <section className="spatial-area">
        <div className="spatial-error" role="alert">
          <h3>3D could not open</h3>
          <p>
            Your concept is safe. Return to 2D, or reload to retry the 3D
            workspace.
          </p>
          <button className="primary-button" onClick={this.props.onExit}>
            Return to 2D
          </button>
        </div>
      </section>
    ) : (
      this.props.children
    );
  }
}
