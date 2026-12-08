import test from "node:test";
import assert from "node:assert/strict";
import { compilePageScript } from "../scripts/page-script.ts";
import vm from "node:vm";

const source = await compilePageScript("mobile-screen");
function page(
  userAgent: string,
  location: Partial<
    Pick<Location, "hostname" | "protocol" | "pathname" | "origin">
  > = {},
) {
  const screen = {
    width: 1920,
    availWidth: 1920,
    height: 1080,
    availHeight: 1055,
  };
  const events: string[] = [];
  const document = { readyState: "loading" };
  const navigator = { userAgent };
  const window: {
    innerWidth: number;
    innerHeight: number;
    dispatchEvent: (event: Event) => number;
    __shellBroMobileScreen?: Window["__shellBroMobileScreen"];
  } = {
    innerWidth: 420,
    innerHeight: 650,
    dispatchEvent: (event) => events.push(event.type),
  };
  vm.runInNewContext(source, {
    window,
    screen,
    document,
    Event,
    requestAnimationFrame: (callback: () => void) => callback(),
    navigator,
    location: {
      protocol: "https:",
      hostname: "x.com",
      pathname: "/home",
      origin: `https://${location.hostname || "x.com"}`,
      ...location,
    },
  });
  window.__shellBroMobileScreen!.apply("https://localhost");
  return {
    screen,
    window,
    document,
    events,
    applyAgent(agent: string) {
      navigator.userAgent = agent;
      window.__shellBroMobileScreen!.apply("https://localhost");
    },
  };
}

test("mobile screen follows repeated viewport growth and shrink, including zoom", () => {
  const { screen, window } = page(
    "Mozilla/5.0 (iPhone) Mobile/15E148 Safari/604.1",
  );
  for (const [width, height] of [
    [420, 650],
    [1100, 800],
    [420, 650],
    [1000, 750],
    [390, 600],
    [312, 480],
  ]) {
    window.innerWidth = width;
    window.innerHeight = height;
    assert.equal(screen.width, width);
    assert.equal(screen.availWidth, width);
    assert.equal(screen.height, height);
    assert.equal(screen.availHeight, height);
  }
});

test("desktop UA and the local start page retain their native screen dimensions", () => {
  assert.equal(page("Mozilla/5.0 (Macintosh) Safari/605.1").screen.width, 1920);
  for (const location of [
    { protocol: "tauri:" },
    { hostname: "tauri.localhost" },
    {
      hostname: "127.0.0.1",
      pathname: "/start.html",
      origin: "https://localhost",
    },
    { hostname: "localhost", pathname: "/start.html" },
    { hostname: "localhost", pathname: "/history.html" },
  ]) {
    assert.equal(page("iPhone Mobile", location).screen.width, 1920);
  }
  assert.equal(
    page("Android Mobile", { hostname: "localhost" }).screen.width,
    420,
  );
});

test("the webview's mobile UA enables responsive metrics and its desktop UA restores them", () => {
  const { screen, window, applyAgent } = page("Macintosh Safari");
  applyAgent("iPhone Mobile");
  assert.equal(screen.width, 420);
  window.innerWidth = 1100;
  assert.equal(screen.width, 1100);
  applyAgent("Macintosh Safari");
  assert.equal(screen.width, 1920);
  assert.equal(screen.availHeight, 1055);
  applyAgent("Android Mobile/1");
  window.innerWidth = 390;
  assert.equal(screen.width, 390);
});

test("a viewport that settles during loading triggers one layout update after load", () => {
  const { window, document, events, applyAgent } = page("iPhone Mobile");
  window.innerWidth = 980;
  applyAgent("iPhone Mobile");
  assert.deepEqual(events, []);
  window.innerWidth = 420;
  document.readyState = "complete";
  applyAgent("iPhone Mobile");
  assert.deepEqual(events, ["resize"]);
  applyAgent("iPhone Mobile");
  assert.deepEqual(events, ["resize"]);
  applyAgent("Macintosh Safari");
  assert.deepEqual(events, ["resize", "resize"]);
});
