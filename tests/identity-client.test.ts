import { describe, expect, it, vi } from "vitest";
import {
  IdentityCreator,
  isAuthError,
  withStaleIdentityRetry,
} from "../src/lib/identity-client";

const authError = () => Object.assign(new Error("stale"), { status: 401 });

describe("anonymous identity (no sign-in step)", () => {
  it("retries the original action once after recovering from a stale identity", async () => {
    const call = vi
      .fn()
      .mockRejectedValueOnce(authError())
      .mockResolvedValueOnce({ ok: true });
    const recover = vi.fn().mockResolvedValue(undefined);
    await expect(withStaleIdentityRetry(call, recover)).resolves.toEqual({ ok: true });
    expect(call).toHaveBeenCalledTimes(2);
    expect(recover).toHaveBeenCalledTimes(1);
  });

  it("does not loop if the retry also returns 401", async () => {
    const call = vi.fn().mockRejectedValue(authError());
    const recover = vi.fn().mockResolvedValue(undefined);
    await expect(withStaleIdentityRetry(call, recover)).rejects.toMatchObject({ status: 401 });
    expect(call).toHaveBeenCalledTimes(2);
    expect(recover).toHaveBeenCalledTimes(1);
  });

  it("does not recover for non-auth errors", async () => {
    const boom = Object.assign(new Error("boom"), { status: 500 });
    const call = vi.fn().mockRejectedValue(boom);
    const recover = vi.fn().mockResolvedValue(undefined);
    await expect(withStaleIdentityRetry(call, recover)).rejects.toBe(boom);
    expect(call).toHaveBeenCalledTimes(1);
    expect(recover).not.toHaveBeenCalled();
  });

  it("dedupes concurrent identity creation (double-tap safe)", async () => {
    const creator = new IdentityCreator<{ id: string }>();
    let release!: (v: { id: string }) => void;
    const create = vi.fn(
      () => new Promise<{ id: string }>((resolve) => { release = resolve; }),
    );
    const a = creator.ensure(create);
    const b = creator.ensure(create);
    release({ id: "one" });
    await expect(a).resolves.toEqual({ id: "one" });
    await expect(b).resolves.toEqual({ id: "one" });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("recognises only 401 as an auth error", () => {
    expect(isAuthError(authError())).toBe(true);
    expect(isAuthError(new Error("nope"))).toBe(false);
    expect(isAuthError(null)).toBe(false);
  });
});
