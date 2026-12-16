/**
 * Unit tests of the ad providers. They draw into a page, so they run in jsdom; nothing reaches the network
 * (Google's scripts are never loaded: the tests watch the `<script>` elements the adapters add).
 */
import { baseUnitTestConfig } from '@zappyo/config/vitest';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  ...baseUnitTestConfig,
  test: { ...baseUnitTestConfig.test, environment: 'jsdom' },
});
