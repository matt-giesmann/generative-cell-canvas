import { Component, type ReactNode } from "react";

interface Props {
  /** When this changes after an error, the boundary tries its children again. */
  resetKey: unknown;
  children: ReactNode;
}

/** Keeps a throw while drawing (it happens in an effect) from blanking the whole app. */
export class RenderBoundary extends Component<Props, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (this.state.error) {
      return <p role="alert" className="text-sm text-red-400">Could not draw the image: {this.state.error.message}</p>;
    }
    return this.props.children;
  }
}
