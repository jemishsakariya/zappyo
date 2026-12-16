'use client';

import { Component, type ReactNode } from 'react';

type AdErrorBoundaryProps = { readonly children: ReactNode };
type AdErrorBoundaryState = { readonly hasFailed: boolean };

/**
 * Each slot's own error boundary (ads-and-consent.md section 3, Isolation): a slot that throws while it
 * draws disappears, and the page around it carries on. React offers error boundaries only as classes.
 */
export class AdErrorBoundary extends Component<AdErrorBoundaryProps, AdErrorBoundaryState> {
  override state: AdErrorBoundaryState = { hasFailed: false };

  static getDerivedStateFromError(): AdErrorBoundaryState {
    return { hasFailed: true };
  }

  override render(): ReactNode {
    return this.state.hasFailed ? null : this.props.children;
  }
}
