import { expect, test } from 'vitest';
test('frontend runtime is configured', () => expect(import.meta.env.MODE).toBe('test'));
