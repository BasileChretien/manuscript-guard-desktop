// No test leaves a key in Windows. The panel's test has the app keep one, and this is what takes it
// out again, tried on the real store with a key that is nobody's.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, test } from "node:test";
import { cmdkey, forgetKey, forgetLeftKeys, isKept, nameOf } from "../support/kept-key.ts";

/** An address nobody answers at: a server had it, and is closed. */
async function left(): Promise<string> {
  const { address, close } = await answering();
  await close();
  return address;
}

async function answering() {
  const server = createServer();
  await new Promise<void>((listens) => server.listen(0, "127.0.0.1", listens));
  const close = () => new Promise<void>((closed) => void server.close(() => closed()));
  return { address: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, close };
}

describe("a key that a test had kept", () => {
  const used: string[] = [];
  const keep = (address: string) => {
    used.push(address);
    cmdkey("/generic", nameOf(address), "/user:nobody", "/pass:invented");
    assert.ok(isKept(address));
    return address;
  };
  afterEach(() => {
    for (const one of used.splice(0)) forgetKey(one);
  });

  test("is gone once it is forgotten, and others stay", async () => {
    const [one, other] = [keep(await left()), keep(await left())];
    forgetKey(one);
    assert.equal(isKept(one), false);
    assert.equal(isKept(other), true);
    // A second time there is nothing to forget, and nothing goes wrong.
    forgetKey(one);
  });

  test("stays when Windows is asked as Node quotes it, and Windows says that all went well", async () => {
    const one = keep(await left());
    const { status } = spawnSync("cmdkey.exe", [`/delete:${nameOf(one)}`]);
    assert.equal(status, 0);
    assert.equal(isKept(one), true);
  });

  test("goes with the next run where a run was stopped, and stays while its test still runs", async () => {
    const stopped = keep(await left());
    const running = await answering();
    try {
      keep(running.address);
      await forgetLeftKeys();
      assert.equal(isKept(stopped), false);
      assert.equal(isKept(running.address), true);
    } finally {
      await running.close();
    }
  });
});
