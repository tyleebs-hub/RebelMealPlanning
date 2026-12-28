import { describe, expect, it } from "vitest";
import { afterSending, pending, readSent } from "./sent";

const line = (key: string, id: string, count: number) => ({ key, name: key, id, count });

describe("what still needs sending", () => {
  it("sends everything the first time and nothing the second", () => {
    const cart = [line("eggs", "e12", 1), line("milk", "m1", 2)];
    const first = pending(cart, null);
    expect(first.send.map((s) => [s.key, s.add])).toEqual([["eggs", 1], ["milk", 2]]);
    const sent = afterSending(null, first.send, "now");
    expect(pending(cart, sent)).toEqual({ send: [], extra: [] });
  });
  it("sends only the difference when a count goes up", () => {
    const sent = afterSending(null, pending([line("eggs", "e12", 1)], null).send, "now");
    const more = pending([line("eggs", "e12", 3)], sent);
    expect(more.send.map((s) => s.add)).toEqual([2]);
    expect(afterSending(sent, more.send, "later").items.eggs).toEqual({ id: "e12", n: 3 });
  });
  it("says what is still in the store's cart after a removal, a cut or a swap", () => {
    const sent = afterSending(null, pending([line("eggs", "e12", 2), line("towels", "t", 1), line("beans", "black", 1)], null).send, "now");
    const p = pending([line("eggs", "e12", 1), line("beans", "pinto", 1)], sent);
    expect(p.send.map((s) => s.id)).toEqual(["pinto"]);
    expect(p.extra.map((e) => [e.key, e.n])).toEqual([["eggs", 1], ["beans", 1], ["towels", 1]]);
  });
  it("reads the older record that held bare counts", () => {
    expect(readSent({ at: "x", items: { eggs: 1 } })?.items.eggs).toEqual({ id: "", n: 1 });
  });
});
