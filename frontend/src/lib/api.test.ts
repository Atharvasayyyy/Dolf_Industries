import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api, apiResponse, ApiError, send } from "./api";
const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  refreshSession: vi.fn(),
  toast: vi.fn(),
}));
vi.mock("./supabase", () => ({
  supabase: {
    auth: {
      getSession: mocks.getSession,
      refreshSession: mocks.refreshSession,
    },
  },
}));
vi.mock("sonner", () => ({ toast: { error: mocks.toast } }));
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
  mocks.getSession
    .mockReset()
    .mockResolvedValue({ data: { session: { access_token: "old-token" } } });
  mocks.refreshSession.mockReset().mockResolvedValue({ error: null });
  mocks.toast.mockReset();
});
afterEach(() => vi.unstubAllGlobals());
test('all form mutations normalize blank optional dates and numbers, recursively', async () => {
  vi.mocked(fetch).mockResolvedValue(new Response('{}'));
  await send('/jobs', 'POST', {po_date:'',delivery_date:'  ',notes:'',email:'',
    plans:[{manufacturing_days:'',planned_start_date:'',manufacturing_team:'',stage_template_id:''}],po_value:0});
  expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body))).toEqual({
    po_date:null,delivery_date:null,notes:'',email:null,
    plans:[{manufacturing_days:null,planned_start_date:null,manufacturing_team:'',stage_template_id:null}],po_value:0});
});
test("binary requests refresh an expired session once and preserve the response", async () => {
  mocks.getSession
    .mockResolvedValueOnce({ data: { session: { access_token: "old-token" } } })
    .mockResolvedValueOnce({
      data: { session: { access_token: "new-token" } },
    });
  vi.mocked(fetch)
    .mockResolvedValueOnce(new Response("{}", { status: 401 }))
    .mockResolvedValueOnce(
      new Response("csv bytes", { headers: { "Content-Type": "text/csv" } }),
    );
  const response = await apiResponse("/exports/jobs?fmt=csv");
  expect(await response.text()).toBe("csv bytes");
  expect(mocks.refreshSession).toHaveBeenCalledTimes(1);
  const calls = vi.mocked(fetch).mock.calls;
  expect(calls[0][1]?.headers).toMatchObject({
    Authorization: "Bearer old-token",
  });
  expect(calls[1][1]?.headers).toMatchObject({
    Authorization: "Bearer new-token",
  });
});
test("a repeated unauthorized response is not retried indefinitely and structured errors reach the caller", async () => {
  vi.mocked(fetch).mockImplementation(
    async () =>
      new Response(
        JSON.stringify({
          error: { code: "AUTH_REQUIRED", message: "Please sign in" },
        }),
        { status: 401 },
      ),
  );
  await expect(apiResponse("/exports/jobs")).rejects.toMatchObject({
    status: 401,
    code: "AUTH_REQUIRED",
    message: "Please sign in",
  });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(mocks.refreshSession).toHaveBeenCalledTimes(1);
  vi.mocked(fetch).mockResolvedValueOnce(
    new Response(
      JSON.stringify({
        error: {
          code: "FORBIDDEN",
          message: "Permission required: stores.export",
        },
      }),
      { status: 403 },
    ),
  );
  await expect(
    apiResponse("/exports/stock-transactions"),
  ).rejects.toBeInstanceOf(ApiError);
});
test("existing JSON consumers still receive parsed JSON and network failures remain meaningful", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(
    new Response('{"total":3}', {
      headers: { "Content-Type": "application/json" },
    }),
  );
  expect(await api<{ total: number }>("/jobs")).toEqual({ total: 3 });
  vi.mocked(fetch).mockRejectedValueOnce(new TypeError("Failed to fetch"));
  await expect(apiResponse("/exports/jobs")).rejects.toMatchObject({
    status: 0,
    code: "NETWORK_ERROR",
  });
});
