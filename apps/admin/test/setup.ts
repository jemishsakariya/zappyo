/** Runs before every unit and component test file. */
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

import { toast } from '@/components/feedback/toast-store';

afterEach(() => {
  cleanup();
  toast.clear();
});
