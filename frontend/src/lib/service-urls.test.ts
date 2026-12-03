import { afterEach, expect, test, vi } from 'vitest';
import { publicSupabaseUrl } from './service-urls';
afterEach(()=>vi.unstubAllEnvs());
test('shared preview proxies local Auth and signed Storage URLs on the current public origin',()=>{
  vi.stubEnv('VITE_SUPABASE_URL','http://127.0.0.1:15421');vi.stubEnv('VITE_SUPABASE_PROXY_PATH','/supabase');
  expect(publicSupabaseUrl('http://127.0.0.1:15421')).toBe(`${location.origin}/supabase/`);
  expect(publicSupabaseUrl('http://127.0.0.1:15421/storage/v1/object/sign/file.pdf?token=sample')).toBe(`${location.origin}/supabase/storage/v1/object/sign/file.pdf?token=sample`);
  expect(publicSupabaseUrl('https://other.example/file.pdf')).toBe('https://other.example/file.pdf');
});
test('production URLs remain unchanged and unsafe proxy prefixes cannot redirect requests',()=>{
  vi.stubEnv('VITE_SUPABASE_URL','http://127.0.0.1:15421');vi.stubEnv('VITE_SUPABASE_PROXY_PATH','');
  expect(publicSupabaseUrl('http://127.0.0.1:15421/auth/v1')).toBe('http://127.0.0.1:15421/auth/v1');
  vi.stubEnv('VITE_SUPABASE_PROXY_PATH','//other.example');
  expect(publicSupabaseUrl('http://127.0.0.1:15421/auth/v1')).toBe('http://127.0.0.1:15421/auth/v1');
});
