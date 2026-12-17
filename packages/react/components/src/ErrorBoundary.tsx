import { Component, type ReactNode } from "react";
import { formatBoundaryError } from "@inflatable-cookie/poodle-core/internal";

import { Button } from "./Button";
import { EmptyState } from "./EmptyState";

export interface ErrorBoundaryProps {
  children: ReactNode;
  title?: string;
  retryLabel?: string;
}

interface ErrorBoundaryState {
  errorMessage: string | null;
}

/**
 * Mirrors the Svelte `<svelte:boundary>` wrapper. React error boundaries
 * require a class component — the only one in the package.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { errorMessage: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { errorMessage: formatBoundaryError(error) };
  }

  reset = (): void => {
    this.setState({ errorMessage: null });
  };

  override render(): ReactNode {
    const { children, title = "Something went wrong", retryLabel = "Try again" } = this.props;

    if (this.state.errorMessage !== null) {
      return (
        <EmptyState
          title={title}
          message={this.state.errorMessage}
          actions={
            <Button variant="secondary" onClick={this.reset}>
              {retryLabel}
            </Button>
          }
        />
      );
    }

    return children;
  }
}
