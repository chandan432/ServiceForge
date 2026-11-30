import { z } from "zod";

export const positiveId = z.number().int().positive().safe();
export const nonblank = z.string().regex(/\S/, "Must not be blank");
const localDateTime = z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,9})?)?$/);
export const jobSchema = z.object({
  id: positiveId, technicianId: positiveId, startTime: localDateTime, endTime: localDateTime,
  status: z.enum(["SCHEDULED", "COMPLETED", "CANCELLED"]), requiredSkill: z.string().nullable()
});
export const technicianSchema = z.object({
  id: positiveId, name: z.string(), region: z.string(), skills: z.array(z.string())
});
export const partSchema = z.object({
  sku: z.string(), name: z.string(), availableQuantity: z.number().int().nonnegative()
});
export const statusSchema = z.enum(["HELD", "CONFIRMED", "RELEASED", "EXPIRED"]);
export const reservationSchema = z.object({
  id: z.string(), jobId: positiveId, sku: z.string(), quantity: z.number().int().positive(),
  owner: z.string(), requestId: z.string(), createdAt: z.string(), expiresAt: z.string(),
  notes: z.string().nullable(), status: statusSchema
});
export const reservationResultSchema = z.object({
  originalResult: reservationSchema, currentStatus: statusSchema
});
export const conflictsSchema = z.object({
  jobId: positiveId, technicianId: positiveId,
  conflicts: z.array(z.object({ jobId: positiveId, startTime: localDateTime, endTime: localDateTime }))
});

export class BackendError extends Error {
  constructor(public readonly code: string, message: string, public readonly status?: number) {
    super(message);
  }
}

export class Backend {
  private readonly base: URL;
  constructor(baseUrl: string) {
    try {
      this.base = new URL(baseUrl);
    } catch (error: unknown) {
      if (error instanceof TypeError) throw new Error("SERVICEFORGE_BASE_URL must be a valid HTTP(S) URL");
      throw error;
    }
    if (!["http:", "https:"].includes(this.base.protocol) || this.base.username || this.base.password ||
        this.base.search || this.base.hash) {
      throw new Error("SERVICEFORGE_BASE_URL must be an HTTP(S) URL without credentials, query, or fragment");
    }
  }

  async request<T>(path: string, schema: z.ZodType<T>, body?: object): Promise<{ data: T; status: number }> {
    const write = body !== undefined;
    const signal = AbortSignal.timeout(5000);
    let response: Response;
    let raw: unknown;
    try {
      response = await fetch(new URL(path, this.base), {
        method: write ? "POST" : "GET",
        headers: write ? { "content-type": "application/json" } : undefined,
        body: write ? JSON.stringify(body) : undefined,
        redirect: "error",
        signal
      });
      raw = await response.json();
    } catch (error: unknown) {
      if (signal.aborted) {
        throw new BackendError("TIMEOUT", write
          ? "Write timed out; outcome unknown. Retry only with the same requestId and identical content."
          : "Backend timed out after 5 seconds. Check the backend and retry.");
      }
      if (error instanceof SyntaxError) {
        throw new BackendError("INVALID_RESPONSE", write
          ? "Backend returned invalid JSON; write outcome may be unknown. Retry only with the same requestId and identical content."
          : "Backend returned invalid JSON. Check the backend version and retry.");
      }
      if (error instanceof TypeError) {
        throw new BackendError("CONNECTION_ERROR", write
          ? "Backend connection failed; write outcome may be unknown. Retry only with the same requestId and identical content."
          : "Cannot reach backend. Start it and check SERVICEFORGE_BASE_URL.");
      }
      throw error;
    }
    if (!response.ok) {
      const errorBody = z.object({ message: z.string() }).safeParse(raw);
      if ([400, 403, 404, 409].includes(response.status) && errorBody.success) {
        throw new BackendError("BACKEND_ERROR", errorBody.data.message, response.status);
      }
      throw new BackendError("BACKEND_ERROR", write
        ? "Backend failed unexpectedly; write outcome may be unknown. Retry only with the same requestId and identical content."
        : "Backend returned an unexpected error. Check backend availability and version.", response.status);
    }
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      throw new BackendError("INVALID_RESPONSE", write
        ? "Unexpected backend response; write outcome may be unknown. Retry only with the same requestId and identical content."
        : "Unexpected backend response. Check backend version.");
    }
    return { data: parsed.data, status: response.status };
  }
}
