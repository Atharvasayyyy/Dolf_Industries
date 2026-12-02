import { beforeEach, afterEach, expect, test, vi } from "vitest";
import {
  documentContentType,
  uploadDocument,
  MAX_DOCUMENT_SIZE,
} from "./documents";
const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  refreshSession: vi.fn(),
}));
vi.mock("./supabase", () => ({ supabase: { auth } }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
class FakeXHR {
  static instances: FakeXHR[] = [];
  upload: {
    onprogress:
      | ((event: {
          lengthComputable: boolean;
          loaded: number;
          total: number;
        }) => void)
      | null;
  } = { onprogress: null };
  status = 200;
  responseText = "{}";
  headers: Record<string, string> = {};
  method = "";
  url = "";
  body: unknown;
  timeout = 0;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  constructor() {
    FakeXHR.instances.push(this);
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(key: string, value: string) {
    this.headers[key] = value;
  }
  send(body: unknown) {
    this.body = body;
  }
  abort() {
    this.onabort?.();
  }
}
beforeEach(() => {
  vi.stubGlobal("XMLHttpRequest", FakeXHR);
  FakeXHR.instances = [];
  auth.getSession
    .mockReset()
    .mockResolvedValue({ data: { session: { access_token: "test-token" } } });
  auth.refreshSession.mockReset().mockResolvedValue({ error: null });
});
afterEach(() => vi.unstubAllGlobals());
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
test("validates allowed types, empty/oversize files and safe office MIME fallback", () => {
  expect(
    documentContentType(
      new File(["pdf"], "order.PDF", { type: "application/pdf" }),
    ),
  ).toBe("application/pdf");
  expect(documentContentType(new File(["office"], "order.docx"))).toContain(
    "wordprocessingml",
  );
  expect(() =>
    documentContentType(new File([], "empty.pdf", { type: "application/pdf" })),
  ).toThrow("non-empty");
  const large = new File(["x"], "large.pdf", { type: "application/pdf" });
  Object.defineProperty(large, "size", { value: MAX_DOCUMENT_SIZE + 1 });
  expect(() => documentContentType(large)).toThrow("20 MB");
  expect(() =>
    documentContentType(new File(["x"], "image.png", { type: "text/html" })),
  ).toThrow("matching extension");
});
test("uploads the actual file with authorization and reports progress; errors and cancellation reject", async () => {
  const progress = vi.fn();
  const file = new File(["%PDF-"], "drawing.pdf", { type: "application/pdf" });
  const controller = new AbortController();
  const result = uploadDocument(
    "/attachments/abc123/content",
    file,
    "application/pdf",
    progress,
    controller.signal,
  );
  await tick();
  const request = FakeXHR.instances[0];
  expect(request.method).toBe("PUT");
  expect(request.headers.Authorization).toBe("Bearer test-token");
  expect(request.body).toBe(file);
  request.upload.onprogress?.({ lengthComputable: true, loaded: 5, total: 10 });
  expect(progress).toHaveBeenCalledWith(50);
  request.onload?.();
  await expect(result).resolves.toBeUndefined();
  const failure = uploadDocument(
    "/attachments/abc123/content",
    file,
    "application/pdf",
    progress,
    controller.signal,
  );
  await tick();
  FakeXHR.instances[1].status = 503;
  FakeXHR.instances[1].responseText =
    '{"error":{"code":"UPLOAD_FAILED","message":"Storage unavailable"}}';
  FakeXHR.instances[1].onload?.();
  await expect(failure).rejects.toThrow("Storage unavailable");
  const cancelled = uploadDocument(
    "/attachments/abc123/content",
    file,
    "application/pdf",
    progress,
    controller.signal,
  );
  await tick();
  controller.abort();
  await expect(cancelled).rejects.toThrow("cancelled");
});
test("refuses arbitrary upload destinations and retries a 401 only after refreshing the session", async () => {
  const file = new File(["%PDF-"], "drawing.pdf", { type: "application/pdf" });
  await expect(
    uploadDocument(
      "https://other.example/upload",
      file,
      "application/pdf",
      () => {},
      new AbortController().signal,
    ),
  ).rejects.toThrow("Invalid upload destination");
  expect(FakeXHR.instances).toHaveLength(0);
  const result = uploadDocument(
    "/attachments/abc123/content",
    file,
    "application/pdf",
    () => {},
    new AbortController().signal,
  );
  await tick();
  FakeXHR.instances[0].status = 401;
  FakeXHR.instances[0].onload?.();
  await tick();
  expect(auth.refreshSession).toHaveBeenCalledTimes(1);
  expect(FakeXHR.instances).toHaveLength(2);
  FakeXHR.instances[1].onload?.();
  await expect(result).resolves.toBeUndefined();
});
