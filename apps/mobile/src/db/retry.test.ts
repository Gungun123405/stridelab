import { retryWhenBusy } from "@/db/retry";

const noSleep = () => Promise.resolve();

describe("retryWhenBusy", () => {
  it("returns the result when nothing goes wrong", async () => {
    await expect(retryWhenBusy(async () => 42, 3, 1, noSleep)).resolves.toBe(42);
  });

  it("tries again after a busy error and then succeeds", async () => {
    let calls = 0;
    const operation = async () => {
      calls += 1;
      if (calls < 3) throw new Error("database is locked");
      return "done";
    };

    await expect(retryWhenBusy(operation, 5, 1, noSleep)).resolves.toBe("done");
    expect(calls).toBe(3);
  });

  it("gives up after the allowed number of attempts", async () => {
    let calls = 0;
    const operation = async () => {
      calls += 1;
      throw new Error("database is locked");
    };

    await expect(retryWhenBusy(operation, 3, 1, noSleep)).rejects.toThrow("database is locked");
    expect(calls).toBe(3);
  });

  it("does not retry other errors", async () => {
    let calls = 0;
    const operation = async () => {
      calls += 1;
      throw new Error("syntax error");
    };

    await expect(retryWhenBusy(operation, 5, 1, noSleep)).rejects.toThrow("syntax error");
    expect(calls).toBe(1);
  });

  it("waits a little longer after each failure", async () => {
    const waits: number[] = [];
    let calls = 0;
    const operation = async () => {
      calls += 1;
      if (calls < 3) throw new Error("SQLITE_BUSY");
      return "ok";
    };

    await retryWhenBusy(operation, 5, 100, async (ms) => {
      waits.push(ms);
    });

    expect(waits).toEqual([100, 200]);
  });
});
