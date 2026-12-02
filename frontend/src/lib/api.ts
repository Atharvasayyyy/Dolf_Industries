import { toast } from 'sonner';
import { supabase } from './supabase';
import type { Page } from './types';
import { permissionDenied } from './permission-events';

export interface FieldError { field: string; message: string }
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details: FieldError[] = []) { super(message); }
}
export function parseError(status: number, body: unknown): ApiError {
  if (typeof body === 'object' && body !== null && 'error' in body) {
    const error = body.error;
    if (typeof error === 'object' && error !== null && 'code' in error && 'message' in error) {
      const details = 'details' in error && Array.isArray(error.details) ? error.details.filter((x): x is FieldError => typeof x === 'object' && x !== null && typeof x.field === 'string' && typeof x.message === 'string') : [];
      return new ApiError(status, String(error.code), String(error.message), details);
    }
  }
  return new ApiError(status, 'REQUEST_FAILED', `Request failed (${status})`);
}
export async function apiResponse(path: string, options: RequestInit = {}, retry = true): Promise<Response> {
  const session = await supabase?.auth.getSession();
  let response: Response;
  try {
    response = await fetch(`${import.meta.env.VITE_API_URL || '/api/v1'}${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...(session?.data.session ? { Authorization: `Bearer ${session.data.session.access_token}` } : {}), ...options.headers } });
  } catch {
    const error = new ApiError(0, 'NETWORK_ERROR', 'Unable to reach the server. Check your connection.');
    toast.error(error.message); throw error;
  }
  if (response.status === 401 && retry && supabase) {
    const { error } = await supabase.auth.refreshSession();
    if (!error) return apiResponse(path, options, false);
  }
  if (!response.ok) {
    const error = parseError(response.status, await response.json().catch(() => null));
    if(response.status===403)permissionDenied(path);
    toast.error(error.message);
    throw error;
  }
  return response;
}
export async function api<T>(path: string, options: RequestInit = {}, retry = true): Promise<T> {
  return (await apiResponse(path, options, retry)).json() as Promise<T>;
}
// Form controls represent unset dates/numbers as strings; the API uses JSON null.
// Keep ordinary text (and required numeric zero) intact.
export function normalizeFormPayload(value: unknown, field = ''): unknown {
  if (typeof value === 'string' && !value.trim() && (
    field.endsWith('_date') || field.endsWith('_id') ||
    ['manufacturing_days','planned_days','email'].includes(field)
  )) return null;
  if (Array.isArray(value)) return value.map(item => normalizeFormPayload(item));
  if (value instanceof Date) return value.toISOString();
  if (value !== null && typeof value === 'object') return Object.fromEntries(
    Object.entries(value).map(([key,item]) => [key,normalizeFormPayload(item,key)]));
  return value;
}
export const send = <T,>(path: string, method: string, body?: unknown) => api<T>(path, { method, ...(body !== undefined ? { body: JSON.stringify(normalizeFormPayload(body)) } : {}) });
export async function allRows<T>(path: string): Promise<T[]> {
  const result: T[] = [];
  for (let page = 1; ; page++) {
    const data = await api<Page<T>>(`${path}${path.includes('?') ? '&' : '?'}page=${page}&page_size=100`);
    result.push(...data.items);
    if (result.length >= data.total) return result;
  }
}
