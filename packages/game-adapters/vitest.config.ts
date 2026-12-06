/**
 * Unit tests (node) and the player's component tests (jsdom: files that start with
 * `// @vitest-environment jsdom`).
 */
import react from '@vitejs/plugin-react';
import { baseUnitTestConfig } from '@zappyo/config/vitest';
import { defineConfig } from 'vitest/config';

export default defineConfig({ ...baseUnitTestConfig, plugins: [react()] });
