import { describe, expect, it, vi } from "vitest";
import { createSigningCommands, type SigningPorts } from "./signing-commands";

const TOKEN = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const PNG = "data:image/png;base64,iVBORw0KGgo";

function setup(overrides: Partial<SigningPorts> = {}) {
  const ports: SigningPorts = {
    signUnsigned: vi.fn(async () => true),
    status: vi.fn(async () => "signed" as const),
    ...overrides,
  };
  return { ports, commands: createSigningCommands({ ports }) };
}

describe("sign", () => {
  it("stores the signature of an unsigned link", async () => {
    const { ports, commands } = setup();
    expect(await commands.sign(TOKEN.toUpperCase(), PNG)).toEqual({ ok: true });
    expect(ports.signUnsigned).toHaveBeenCalledWith(TOKEN, PNG, expect.any(Date));
  });

  it("answers already_signed when the atomic update changed nothing and the link exists", async () => {
    const { commands } = setup({ signUnsigned: async () => false, status: async () => "signed" });
    expect(await commands.sign(TOKEN, PNG)).toEqual({ ok: false, reason: "already_signed" });
  });

  it("answers not_found when the link does not exist", async () => {
    const { commands } = setup({ signUnsigned: async () => false, status: async () => "missing" });
    expect(await commands.sign(TOKEN, PNG)).toEqual({ ok: false, reason: "not_found" });
  });

  it("answers expired when the atomic update changed nothing because the link is past its hour", async () => {
    const { commands } = setup({ signUnsigned: async () => false, status: async () => "expired" });
    expect(await commands.sign(TOKEN, PNG)).toEqual({ ok: false, reason: "expired" });
  });

  it("passes the expiry cutoff, one hour before the injected now, to the atomic update", async () => {
    const now = new Date("2026-01-01T12:00:00Z");
    const ports: SigningPorts = { signUnsigned: vi.fn(async () => true), status: vi.fn(async () => "open" as const) };
    await createSigningCommands({ ports, now: () => now }).sign(TOKEN, PNG);
    expect(ports.signUnsigned).toHaveBeenCalledWith(TOKEN, PNG, new Date("2026-01-01T11:00:00Z"));
  });

  it("rejects a bad token or signature without touching the database", async () => {
    const { ports, commands } = setup();
    expect(await commands.sign("nope", PNG)).toEqual({ ok: false, reason: "invalid" });
    expect(await commands.sign(TOKEN, "data:image/jpeg;base64,AAAA")).toEqual({ ok: false, reason: "invalid" });
    expect(ports.signUnsigned).not.toHaveBeenCalled();
  });
});
