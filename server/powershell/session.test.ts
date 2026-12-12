// The PowerShell session against a fake child process: no real PowerShell starts in a test.
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import { ALLOW_LIST } from "./allowList";
import { demoPsSession } from "./demoSession";
import { asciiJson, parseReply, type PsChild } from "./hostProcess";
import { HOST_ARGS, PsSession, type PsSessionOptions } from "./session";
import { PS_NOT_CONNECTED, PsError, type PsArg, type PsModule } from "./types";

type Req = { id: number; op: string; module?: string; command?: string; args?: Record<string, unknown> };

class FakeChild extends EventEmitter {
  readonly stdout = new PassThrough();
  readonly stderr = new PassThrough();
  readonly lines: string[] = [];
  killed = false;
  answer: (r: Req) => unknown = () => undefined;
  readonly stdin = {
    write: (text: string) => {
      this.lines.push(text);
      const r = JSON.parse(text) as Req;
      const out = this.answer(r);
      if (out !== undefined) this.say(out);
      return true;
    },
    on: () => this.stdin,
  };
  say(value: unknown): void {
    this.stdout.write(`${typeof value === "string" ? value : JSON.stringify(value)}\n`);
  }
  ready(): void {
    this.say({ id: 0, ok: true, data: { ready: true } });
  }
  kill(): boolean {
    this.killed = true;
    this.emit("exit", null);
    this.stdout.end();
    return true;
  }
}

const tick = () => new Promise((r) => setTimeout(r, 5));
async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !check(); i++) await tick();
  expect(check()).toBe(true);
}

const ADMIN = "https://contoso-admin.sharepoint.com";

function setup(answer: (r: Req) => unknown, more: Partial<PsSessionOptions> = {}) {
  const children: FakeChild[] = [];
  const spawned: { exe: string; args: string[] }[] = [];
  const session = new PsSession({
    connectArgs: async (m: PsModule): Promise<Record<string, PsArg>> => (m === "sharepoint" ? { Url: ADMIN } : {}),
    timeouts: { connect: 200, get: 100 },
    spawn: (exe, args) => {
      spawned.push({ exe, args });
      const c = new FakeChild();
      c.answer = answer;
      children.push(c);
      return c as unknown as PsChild;
    },
    ...more,
  });
  return { session, children, spawned };
}

/** Answers like the host script: connect with an account, get with rows. */
const script = (r: Req) => {
  if (r.op === "connect") return { id: r.id, ok: true, data: { account: r.module === "exchange" ? "admin@contoso.example" : null } };
  if (r.op === "disconnect") return { id: r.id, ok: true, data: { disconnected: true } };
  return { id: r.id, ok: true, data: [{ Url: r.args?.Identity ?? null }] };
};

describe("PowerShell session (D-026)", () => {
  it("goes off, starting, connecting, connected and off again", async () => {
    let hold = true;
    const { session, children, spawned } = setup((r) => (hold && r.op === "connect" ? undefined : script(r)));
    expect(session.status()).toMatchObject({ state: "off", connected: [], why: null, checking: false });
    expect((await session.connect("exchange")).state).toBe("starting");
    await until(() => children.length === 1);
    expect(spawned[0]).toEqual({ exe: "powershell.exe", args: HOST_ARGS });
    children[0]!.ready();
    await until(() => session.status().state === "connecting");
    hold = false;
    const sent = JSON.parse(children[0]!.lines[0]!) as Req;
    children[0]!.say(script(sent));
    await until(() => session.status().state === "connected");
    expect(session.status().connected).toEqual([{ module: "exchange", account: "admin@contoso.example" }]);
    expect(session.canRead("Get-EXOMailbox")).toBe(true);
    expect(session.canRead("Get-SPOTenant")).toBe(false);
    expect((await session.disconnect("exchange")).state).toBe("off");
  });

  it("runs both modules in one process and reads through the allow-list", async () => {
    const { session, children } = setup(script);
    await session.connect("sharepoint");
    await session.connect("exchange");
    await until(() => session.status().connected.length === 2);
    expect(children).toHaveLength(1);
    const connect = JSON.parse(children[0]!.lines[0]!) as Req;
    expect(connect).toEqual({ id: 1, op: "connect", module: "sharepoint", args: { Url: ADMIN } });
    expect(await session.get("Get-SPOSite", { Identity: "https://contoso.sharepoint.com/sites/a" })).toEqual([{ Url: "https://contoso.sharepoint.com/sites/a" }]);
  });

  it("refuses a read while its module is not connected", async () => {
    const { session } = setup(script);
    await expect(session.get("Get-SPOTenant")).rejects.toMatchObject({ kind: "notConnected", message: PS_NOT_CONNECTED });
  });

  it("passes hostile values as data, never as script text, and refuses what the allow-list does not name", async () => {
    const { session, children } = setup(script);
    await session.connect("sharepoint");
    await until(() => session.status().state === "connected");
    const hostile = "https://contoso.sharepoint.com/sites/a'$(id);\"`x\u00e9";
    expect(await session.get("Get-SPOSite", { Identity: hostile })).toEqual([{ Url: hostile }]);
    const line = children[0]!.lines.at(-1)!;
    expect(line.endsWith("\n")).toBe(true);
    expect(line.trimEnd()).not.toMatch(/[\n\r\u0080-\uffff]/);
    expect((JSON.parse(line) as Req).args).toEqual({ Identity: hostile });
    const count = children[0]!.lines.length;
    for (const value of ["https://contoso.sharepoint.com/a\nRemove-SPOSite", "$(id)", "https://evil.example/x"]) {
      await expect(session.get("Get-SPOSite", { Identity: value })).rejects.toMatchObject({ kind: "refused" });
    }
    await expect(session.get("Get-SPOSite", { "Identity; Remove-SPOSite": "x" })).rejects.toMatchObject({ kind: "refused" });
    await expect(session.get("Get-SPOSite", { constructor: "x" })).rejects.toMatchObject({ kind: "refused" });
    await expect(session.get("Get-SPOSite", { Limit: 5 })).rejects.toMatchObject({ kind: "refused" });
    await expect(session.get("Set-SPOTenant" as "Get-SPOTenant")).rejects.toMatchObject({ kind: "refused" });
    expect(children[0]!.lines).toHaveLength(count);
  });

  it("refuses a Connect- value the allow-list does not allow", async () => {
    const { session, children } = setup(script, { connectArgs: async () => ({ Url: "https://contoso-admin.sharepoint.com;Remove-SPOSite" }) });
    await session.connect("sharepoint");
    await until(() => session.status().state === "failed");
    expect(session.status().why).toMatch(/Url/);
    expect(children.flatMap((c) => c.lines)).toEqual([]);
  });

  it("ignores output that is not a reply and replies with an unknown id", async () => {
    const { session, children } = setup((r) => (r.op === "connect" ? undefined : script(r)));
    await session.connect("exchange");
    await until(() => children[0]?.lines.length === 1);
    const c = children[0]!;
    c.say("Welcome to Exchange Online");
    c.say('{"not":"a reply"}');
    c.say({ id: 99, ok: true, data: { account: "other@contoso.example" } });
    await tick();
    expect(session.status().state).toBe("starting");
    c.say({ id: 1, ok: true, data: { account: "admin@contoso.example" } });
    await until(() => session.status().state === "connected");
  });

  it("rejects a reply that is not rows as bad output, and a PowerShell error as failed or refused", async () => {
    let next: unknown = "rows";
    const { session } = setup((r) => (r.op === "get" ? { id: r.id, ...(next as object) } : script(r)));
    await session.connect("sharepoint");
    await until(() => session.status().state === "connected");
    next = { ok: true, data: "text" };
    await expect(session.get("Get-SPOTenant")).rejects.toMatchObject({ kind: "badOutput" });
    next = { ok: false, error: "refused: the value of Limit is not allowed." };
    await expect(session.get("Get-SPOTenant")).rejects.toMatchObject({ kind: "refused", message: "the value of Limit is not allowed." });
    next = { ok: false, error: "Access denied" };
    await expect(session.get("Get-SPOTenant")).rejects.toMatchObject({ kind: "failed", message: "Access denied" });
  });

  it("times out a request, ends the process and marks its modules off", async () => {
    let answerGets = false;
    const { session, children } = setup((r) => (r.op === "get" && !answerGets ? undefined : script(r)));
    await session.connect("sharepoint");
    await until(() => session.status().state === "connected");
    const err = await session.get("Get-SPOTenant").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PsError);
    expect((err as PsError).message).toMatch(/did not answer/);
    expect(children[0]!.killed).toBe(true);
    expect(session.status()).toMatchObject({ state: "off", connected: [] });
    answerGets = true;
    await session.connect("sharepoint");
    await until(() => session.status().state === "connected");
    expect(children).toHaveLength(2);
  });

  it("times out a sign-in that never ends", async () => {
    const { session } = setup((r) => (r.op === "connect" ? undefined : script(r)));
    await session.connect("sharepoint");
    await until(() => session.status().state === "failed");
    expect(session.status().why).toMatch(/did not answer/);
  });

  it("reports a process that cannot start, and the reason the script gives at start", async () => {
    const { session, children } = setup(() => undefined);
    await session.connect("exchange");
    await until(() => children.length === 1);
    children[0]!.emit("error", Object.assign(new Error("spawn powershell.exe ENOENT"), { code: "ENOENT" }));
    await until(() => session.status().state === "failed");
    expect(session.status().why).toMatch(/could not start.*ENOENT/);

    const second = setup(() => undefined);
    await second.session.connect("sharepoint");
    await until(() => second.children.length === 1);
    const c = second.children[0]!;
    c.say({ id: 0, ok: false, error: "PowerShell runs in ConstrainedLanguage mode; the sign-in needs FullLanguage mode." });
    c.emit("exit", 1);
    c.stdout.end();
    await until(() => second.session.status().state === "failed");
    expect(second.session.status().why).toMatch(/ConstrainedLanguage/);
  });

  it("keeps the reason a process gives in its last line when it exits first", async () => {
    const { session, children } = setup(() => undefined);
    await session.connect("sharepoint");
    await until(() => children.length === 1);
    const c = children[0]!;
    c.emit("exit", 1);
    c.say({ id: 0, ok: false, error: "PowerShell runs in ConstrainedLanguage mode; the sign-in needs FullLanguage mode." });
    c.stdout.end();
    await until(() => session.status().state === "failed");
    expect(session.status().why).toMatch(/ConstrainedLanguage/);
  });

  it("checks which modules are installed, without waiting, and gives the install command of a missing one", async () => {
    let hold = true;
    const list = [
      { module: "sharepoint", name: ALLOW_LIST.modules.sharepoint.import, version: null },
      { module: "exchange", name: ALLOW_LIST.modules.exchange.import, version: "3.7.2" },
      { module: "teams", name: ALLOW_LIST.modules.teams.import, version: "7.9.0" },
    ];
    const { session, children } = setup((r) => (r.op === "modules" ? (hold ? undefined : { id: r.id, ok: true, data: list }) : script(r)));
    const first = await session.check();
    expect(first.checking).toBe(true);
    expect(first.modules.map((m) => m.installed)).toEqual([null, null, null]);
    await until(() => children[0]?.lines.length === 1);
    expect(JSON.parse(children[0]!.lines[0]!)).toEqual({ id: 1, op: "modules" });
    await session.check();
    expect(children[0]!.lines).toHaveLength(1);
    hold = false;
    children[0]!.say({ id: 1, ok: true, data: list });
    await until(() => !session.status().checking);
    const s = session.status();
    expect(s.state).toBe("off");
    expect(s.modules).toEqual([
      { module: "sharepoint", installed: false, install: "Install-Module -Name Microsoft.Online.SharePoint.PowerShell -Scope CurrentUser", why: null },
      { module: "exchange", installed: true, install: "Install-Module -Name ExchangeOnlineManagement -Scope CurrentUser", why: null },
      { module: "teams", installed: true, install: "Install-Module -Name MicrosoftTeams -Scope CurrentUser", why: null },
    ]);
    expect(children).toHaveLength(1);
  });

  it("leaves the install state unknown when the check fails or answers in another form", async () => {
    const { session } = setup((r) => (r.op === "modules" ? { id: r.id, ok: true, data: "text" } : script(r)));
    await session.check();
    await until(() => !session.status().checking);
    expect(session.status().modules.map((m) => m.installed)).toEqual([null, null, null]);
    const second = setup((r) => (r.op === "modules" ? { id: r.id, ok: false, error: "Get-Module failed" } : script(r)));
    await second.session.check();
    await until(() => !second.session.status().checking);
    expect(second.session.status().modules.map((m) => m.installed)).toEqual([null, null, null]);
  });

  it("marks a module not installed when its Connect fails for a missing module, and keeps the reason on its own row", async () => {
    const missing = "The specified module 'Microsoft.Online.SharePoint.PowerShell' was not loaded because no valid module file was found in any module directory.";
    const { session } = setup((r) => (r.op === "connect" && r.module === "sharepoint" ? { id: r.id, ok: false, error: missing } : script(r)));
    await session.connect("sharepoint");
    await until(() => session.status().state === "failed");
    const [sp, exo] = session.status().modules;
    expect(sp).toMatchObject({ module: "sharepoint", installed: false, why: missing });
    expect(exo).toMatchObject({ module: "exchange", installed: null, why: null });
    await session.connect("exchange");
    await until(() => session.status().connected.length === 1);
    expect(session.status().modules[1]).toMatchObject({ installed: true, why: null });
  });

  it("leaves out a module that keeps a token file (D-009)", async () => {
    const { session } = setup(script, { tokenFileCheck: { sharepoint: async () => "C:/token.bin", exchange: null, teams: null } });
    await session.connect("sharepoint");
    await until(() => session.status().state === "failed");
    expect(session.status().why).toMatch(/token on disk/);
  });
});

describe("reply lines", () => {
  it("parses replies only, and writes requests in plain ASCII", () => {
    expect(parseReply("WARNING: something")).toBeNull();
    expect(parseReply("{bad json")).toBeNull();
    expect(parseReply('{"id":"1","ok":true}')).toBeNull();
    expect(parseReply('{"id":3,"ok":true,"data":[1]}')).toEqual({ id: 3, ok: true, data: [1] });
    expect(asciiJson({ a: "caf\u00e9\n" })).toBe('{"a":"caf\\u00e9\\n"}');
  });
});

describe("demo PowerShell session", () => {
  it("is connected for every module and returns data shaped like the cmdlets", async () => {
    const s = demoPsSession();
    expect(s.status().connected).toEqual([
      { module: "sharepoint", account: "admin@demo-tenant.example" },
      { module: "exchange", account: "admin@demo-tenant.example" },
      { module: "teams", account: "admin@demo-tenant.example" },
    ]);
    expect((await s.check()).modules.every((m) => m.installed && m.install.startsWith("Install-Module -Name "))).toBe(true);
    for (const command of ["Get-CsTeamsClientConfiguration", "Get-CsTenantFederationConfiguration", "Get-CsTeamsMeetingPolicy", "Get-CsTeamsMessagingPolicy"] as const) {
      const [row] = (await s.get(command)) as Record<string, unknown>[];
      expect(Object.keys(row!).sort(), command).toEqual([...ALLOW_LIST.commands[command].select].sort());
    }
    const [tenant] = (await s.get("Get-SPOTenant")) as Record<string, unknown>[];
    expect(Object.keys(tenant!)).toContain("RequireAnonymousLinksExpireInDays");
    const sites = (await s.get("Get-SPOSite", { Limit: "All" })) as Record<string, unknown>[];
    expect(Object.keys(sites[0]!)).toEqual(["Url", "SharingCapability", "ConditionalAccessPolicy", "LockState", "RestrictedAccessControl"]);
    const boxes = (await s.get("Get-EXOMailbox", { RecipientTypeDetails: "SharedMailbox" })) as Record<string, unknown>[];
    expect(boxes.every((b) => b.RecipientTypeDetails === "SharedMailbox")).toBe(true);
    await expect(s.get("Get-SPOSite", { Identity: "$(id)" })).rejects.toMatchObject({ kind: "refused" });
  });
});
