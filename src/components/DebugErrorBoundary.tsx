import { Component, ErrorInfo, ReactNode } from 'react';

interface DebugErrorBoundaryProps {
  children: ReactNode;
  onError?: () => void;
}

interface DebugErrorBoundaryState {
  hasError: boolean;
}

/**
 * Isolates lazy-loaded debug UI failures so missing chunks or errors never crash the game.
 */
export class DebugErrorBoundary extends Component<
  DebugErrorBoundaryProps,
  DebugErrorBoundaryState
> {
  public state: DebugErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): DebugErrorBoundaryState {
    return { hasError: true };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[DebugMode]', error, info.componentStack);
    this.props.onError?.();
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}
