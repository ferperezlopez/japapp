import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// El envío con la base y web-push reemplazados por dobles: se prueba que use el
// cliente de service role y que nunca rompa la acción que lo dispara.
const mocks = vi.hoisted(() => ({
  createServiceRoleClient: vi.fn(),
  insert: vi.fn(),
  rpc: vi.fn(),
  sendNotification: vi.fn(),
}));

vi.mock("@/lib/supabase/serviceRole", () => ({
  createServiceRoleClient: mocks.createServiceRoleClient,
}));
vi.mock("web-push", () => ({
  default: { setVapidDetails: vi.fn(), sendNotification: mocks.sendNotification },
}));

const SUB = { user_id: "u1", endpoint: "https://push.test/1", p256dh: "p", auth: "a" };

async function send() {
  vi.resetModules();
  const { sendPushToUsers } = await import("./send");
  return sendPushToUsers(["u1"], { title: "T", body: "B" }, { kind: "evento_nuevo" });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "clave");
  vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  vi.stubEnv("VAPID_SUBJECT", "mailto:a@b.test");
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.insert.mockResolvedValue({ error: null });
  mocks.rpc.mockResolvedValue({ data: [SUB] });
  mocks.createServiceRoleClient.mockReturnValue({
    from: (table: string) => ({ insert: (rows: unknown) => mocks.insert(table, rows) }),
    rpc: mocks.rpc,
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("sendPushToUsers", () => {
  it("registra el aviso y lo manda a cada suscripción", async () => {
    expect(await send()).toEqual({ subscriptionCount: 1 });
    expect(mocks.insert.mock.calls.map((c) => c[0])).toEqual([
      "notification_sends",
      "notification_recipients",
    ]);
    expect(mocks.sendNotification).toHaveBeenCalledTimes(1);
  });

  it("borra la suscripción que el servicio de push da por vencida", async () => {
    mocks.sendNotification.mockRejectedValue({ statusCode: 410 });
    await send();
    expect(mocks.rpc).toHaveBeenCalledWith("prune_push_subscription", { p_endpoint: SUB.endpoint });
  });

  it("sin la clave de service role no avisa, pero tampoco falla", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(await send()).toEqual({ subscriptionCount: 0 });
    expect(mocks.createServiceRoleClient).not.toHaveBeenCalled();
  });
});
