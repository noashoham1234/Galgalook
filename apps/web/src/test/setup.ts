import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});

// jsdom has no real scrolling: the app scrolls to the top on every page change (AppShell).
if (typeof window !== 'undefined') window.scrollTo = () => undefined;
