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
