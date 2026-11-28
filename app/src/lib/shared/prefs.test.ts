import vm from "node:vm";

import { describe, expect, it } from "vitest";

import { DEFAULT_PREFS, parsePrefs, PREFS_KEY, prefsBootScript } from "./prefs";

describe("parsePrefs", () => {
  it("returns the defaults when nothing is stored", () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs("")).toEqual(DEFAULT_PREFS);
  });

  it("keeps known values and falls back for everything else", () => {
    expect(parsePrefs('{"sidebar":"collapsed"}').sidebar).toBe("collapsed");
    expect(parsePrefs('{"sidebar":"sideways"}').sidebar).toBe("expanded");
    expect(parsePrefs('{"sidebar":true}').sidebar).toBe("expanded");
    expect(parsePrefs('{"unknown":"collapsed"}')).toEqual(DEFAULT_PREFS);
  });

  it("reads every preference independently", () => {
    expect(parsePrefs('{"motion":"reduce","feedView":"compact","sound":"off"}')).toEqual({
      ...DEFAULT_PREFS,
      motion: "reduce",
      feedView: "compact",
      sound: "off",
    });
    // One bad value does not spoil the others.
    expect(parsePrefs('{"motion":"fast","feedView":"grid"}')).toEqual({
      ...DEFAULT_PREFS,
      feedView: "grid",
    });
  });

  it("opens the feed as a list unless the old setting chose the grid", () => {
    expect(DEFAULT_PREFS.feedView).toBe("list");
    // The swipe deck was the old default and was saved with any other choice.
    expect(parsePrefs('{"feed":"swipe","locale":"ru"}').feedView).toBe("list");
    expect(parsePrefs('{"feed":"grid"}').feedView).toBe("grid");
    // Once the new setting exists, the old one says nothing.
    expect(parsePrefs('{"feed":"grid","feedView":"compact"}').feedView).toBe("compact");
    // The swipe deck is gone: a view saved before it went reads as the cards.
    expect(parsePrefs('{"feedView":"swipe"}').feedView).toBe("list");
    expect(parsePrefs('{"feed":"grid"}')).not.toHaveProperty("feed");
  });

  it("survives corrupt or unexpected JSON", () => {
    for (const raw of ["{", "null", "[]", '"collapsed"', "42"]) {
      expect(parsePrefs(raw)).toEqual(DEFAULT_PREFS);
    }
  });

  it("ignores keys inherited from the object prototype", () => {
    expect(parsePrefs('{"__proto__":{"sidebar":"collapsed"}}').sidebar).toBe("expanded");
  });
});

/** Runs the start-up script against a fake page and returns the attributes it set. */
function boot(stored: string | null | Error): Record<string, string> {
  const attributes: Record<string, string> = {};
  const context = {
    localStorage: {
      getItem(key: string) {
        if (stored instanceof Error) throw stored;
        return key === PREFS_KEY ? stored : null;
      },
    },
    document: {
      documentElement: {
        setAttribute(name: string, value: string) {
          attributes[name] = value;
        },
      },
    },
  };
  vm.runInNewContext(prefsBootScript(), context);
  return attributes;
}

describe("prefsBootScript", () => {
  it("sets nothing for a first-time visitor", () => {
    expect(boot(null)).toEqual({});
  });

  it("applies a saved non-default choice", () => {
    expect(boot('{"sidebar":"collapsed"}')).toEqual({ "data-sidebar": "collapsed" });
  });

  it("leaves the default state without an attribute", () => {
    expect(boot('{"sidebar":"expanded"}')).toEqual({});
    expect(boot('{"motion":"system"}')).toEqual({});
  });

  it("docks the wallet in a saved corner before the first paint", () => {
    expect(boot('{"dock":"bottom-left"}')).toEqual({ "data-dock": "bottom-left" });
    expect(boot('{"dock":"top-right"}')).toEqual({});
    expect(boot('{"dock":"middle"}')).toEqual({});
  });

  it("mirrors the motion override in both directions", () => {
    expect(boot('{"motion":"reduce"}')).toEqual({ "data-motion": "reduce" });
    expect(boot('{"motion":"full","sidebar":"collapsed"}')).toEqual({
      "data-motion": "full",
      "data-sidebar": "collapsed",
    });
  });

  it("applies the dimmed theme before anything is painted", () => {
    expect(boot('{"theme":"dimmed"}')).toEqual({ "data-theme": "dimmed" });
    expect(boot('{"theme":"dark"}')).toEqual({});
    expect(boot('{"theme":"light"}')).toEqual({});
  });

  it("keeps preferences that only React reads out of the markup", () => {
    expect(boot('{"feedView":"grid","sound":"off"}')).toEqual({});
  });

  it("never copies a value that is not on the allow-list", () => {
    expect(boot('{"sidebar":"\\"><script>alert(1)</script>"}')).toEqual({});
    expect(boot('{"sidebar":["collapsed"]}')).toEqual({});
  });

  it("does not throw on corrupt data or blocked storage", () => {
    expect(boot("{not json")).toEqual({});
    expect(boot("null")).toEqual({});
    expect(boot(new Error("storage is blocked"))).toEqual({});
  });

  it("cannot close the script element it is embedded in", () => {
    expect(prefsBootScript()).not.toContain("</");
  });
});
