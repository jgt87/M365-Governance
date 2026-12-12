// The recommended baseline for the Teams settings: one table, one entry per setting, with the
// recommended value, the risk level when the tenant differs, why, and what to change in the Teams
// admin center. Every setting comes from one PowerShell Get- command (its `source`, D-012, D-026);
// without a session it shows PS_NOT_CONNECTED, never "fine". Pure.
import { formatCount } from "../../format";
import type { RiskLevel } from "../../model";
import type { Reading } from "../tenant/baseline";
import type { TeamsSource, TeamsValues } from "./model";
import { AUTO_ADMIT_ALL, STORAGE_SWITCHES, TRIAL_BLOCKED, type AutoAdmit } from "./names";
import { LOBBY_WORD, SWITCH_WORD } from "./words";

export type { Reading };

/** One setting: where it comes from and how its value is judged. */
interface Entry<S extends TeamsSource> {
  /** The setting as the Teams admin center names it. */
  setting: string;
  recommended: string;
  /** The finding's level when the tenant differs. */
  level: RiskLevel;
  /** The finding's title. */
  title: string;
  why: string;
  /** What to change, and where. */
  change: string;
  source: S;
  /** The value and whether it meets the baseline; null: PowerShell gave no value ("Not available"). */
  read: (v: TeamsValues[S]) => Reading | null;
}

export type BaselineSetting = { [S in TeamsSource]: Entry<S> }[TeamsSource];

const onOff = (v: boolean) => (v ? SWITCH_WORD.on : SWITCH_WORD.off);

/** A switch whose recommended state is `want`. */
const readSwitch = (v: boolean | null, want: boolean): Reading | null => (v === null ? null : { value: onOff(v), ok: v === want });

const SETTINGS = "Teams admin center, Teams, Teams settings";
const EXTERNAL = "Teams admin center, Users, External access";
const MEETINGS = "Teams admin center, Meetings, Meeting policies, Global (Org-wide default)";
const MESSAGING = "Teams admin center, Messaging, Messaging policies, Global (Org-wide default)";

function readEmail(on: boolean | null, domains: number | null): Reading | null {
  if (on === null) return null;
  if (!on) return { value: SWITCH_WORD.off, ok: true };
  if (domains === null) return { value: SWITCH_WORD.on, ok: null };
  return domains > 0 ? { value: `${SWITCH_WORD.on}, from ${formatCount(domains, "sender domain")}`, ok: true } : { value: `${SWITCH_WORD.on}, from any sender`, ok: false };
}

/** No third-party storage provider is on. */
const NO_PROVIDER = "No provider";

function readStorage(on: (keyof typeof STORAGE_SWITCHES)[] | null): Reading | null {
  if (on === null) return null;
  return { value: on.length ? on.map((k) => STORAGE_SWITCHES[k]).join(", ") : NO_PROVIDER, ok: on.length === 0 };
}

function readExternal(v: TeamsValues["federation"]): Reading | null {
  if (v.federation === null) return null;
  if (!v.federation) return { value: SWITCH_WORD.off, ok: true };
  if (v.allowedDomains === "listed") return { value: "Only allowed domains", ok: true };
  if (v.allowedDomains === null) return null;
  const blocked = v.blockedDomains === null ? "" : ` (${formatCount(v.blockedDomains, "blocked domain")})`;
  return { value: `All external domains${blocked}`, ok: false };
}

function readConsumer(v: TeamsValues["federation"]): Reading | null {
  if (v.consumer === null) return null;
  if (!v.consumer) return { value: SWITCH_WORD.off, ok: true };
  const who = v.consumerInbound === null ? "" : v.consumerInbound ? ", they can start chats" : ", only people in the organization start chats";
  return { value: `${SWITCH_WORD.on}${who}`, ok: false };
}

/** Trial-only tenants matter only while external access is on. */
function readTrial(v: TeamsValues["federation"]): Reading | null {
  if (v.trialTenants === null) return null;
  return { value: v.trialTenants, ok: v.trialTenants === TRIAL_BLOCKED || v.federation === false };
}

function readLobby(v: AutoAdmit | null): Reading | null {
  return v === null ? null : { value: LOBBY_WORD[v], ok: v !== AUTO_ADMIT_ALL };
}

function readRecording(v: TeamsValues["meeting"]): Reading | null {
  if (v.cloudRecording === null) return null;
  if (!v.cloudRecording) return { value: `Recording ${SWITCH_WORD.off.toLowerCase()}`, ok: true };
  const d = v.recordingExpiryDays;
  if (d === null) return null;
  return d > 0 ? { value: `After ${formatCount(d, "day")}`, ok: true } : { value: "Never", ok: false };
}

const entry = <S extends TeamsSource>(e: Entry<S>): BaselineSetting => e as unknown as BaselineSetting;

export const BASELINE = {
  guestAccess: entry({
    source: "client", setting: "Guest access", recommended: SWITCH_WORD.off, level: "low",
    title: "Guests can use Teams",
    why: "People outside the organization can be added to teams and see their channels, chats and files. Keep it on only when the guests are reviewed (Guests view).",
    change: `Teams admin center, Users, Guest access: set "Guest access" to Off, or review the guests regularly.`,
    read: (v) => readSwitch(v.guestAccess, false),
  }),
  emailIntoChannel: entry({
    source: "client", setting: "Email into a channel", recommended: "Off, or only from listed domains", level: "low",
    title: "Anyone can send email into channels",
    why: "Every channel has an email address, and mail from any sender is posted in the channel, also phishing and spam.",
    change: `${SETTINGS}, Email integration: turn off "Users can send emails to a channel email address", or accept channel email only from listed SMTP domains.`,
    read: (v) => readEmail(v.emailIntoChannel, v.emailSenderDomains),
  }),
  cloudStorage: entry({
    source: "client", setting: "Third-party cloud storage", recommended: NO_PROVIDER, level: "low",
    title: "Third-party cloud storage allowed in Teams",
    why: "People can add storage outside Microsoft 365 to Teams, where labels, retention and the organization's sharing settings do not apply.",
    change: `${SETTINGS}, Files: turn off each third-party storage provider.`,
    read: (v) => readStorage(v.cloudStorage),
  }),
  externalAccess: entry({
    source: "federation", setting: "External access", recommended: "Only allowed domains, or off", level: "medium",
    title: "External access open to all domains",
    why: "People in any other organization can find, chat with and call people in the organization, which phishing and malware campaigns in Teams use.",
    change: `${EXTERNAL}, Organization settings: choose "Allow only specific external domains" and list them, or block all external domains.`,
    read: readExternal,
  }),
  consumer: entry({
    source: "federation", setting: "Chat with unmanaged Teams accounts", recommended: SWITCH_WORD.off, level: "low",
    title: "Chat with personal Teams accounts allowed",
    why: "People can chat with personal Teams accounts that no organization manages, so nobody can check who is behind them.",
    change: `${EXTERNAL}: turn off "People in my organization can communicate with unmanaged Teams accounts".`,
    read: readConsumer,
  }),
  trialTenants: entry({
    source: "federation", setting: "External access with trial-only tenants", recommended: TRIAL_BLOCKED, level: "low",
    title: "Trial-only tenants can reach people",
    why: "Tenants with only trial licenses cost nothing to make, and attackers use them to start chats and calls.",
    change: `${EXTERNAL}: block communication with tenants that have only trial licenses (ExternalAccessWithTrialTenants).`,
    read: readTrial,
  }),
  anonymousJoin: entry({
    source: "meeting", setting: "Anonymous users can join a meeting", recommended: SWITCH_WORD.off, level: "low",
    title: "Anonymous users can join meetings",
    why: "People who do not sign in can join meetings with a link, so nobody knows who they are.",
    change: `${MEETINGS}, Meeting join & lobby: turn off "Anonymous users can join a meeting".`,
    read: (v) => readSwitch(v.anonymousJoin, false),
  }),
  anonymousStart: entry({
    source: "meeting", setting: "Anonymous users and dial-in callers can start a meeting", recommended: SWITCH_WORD.off, level: "medium",
    title: "Anonymous users can start meetings",
    why: "A meeting can start and go on with no one from the organization in it.",
    change: `${MEETINGS}, Meeting join & lobby: turn off "Anonymous users and dial-in callers can start a meeting".`,
    read: (v) => readSwitch(v.anonymousStart, false),
  }),
  lobbyBypass: entry({
    source: "meeting", setting: "Who can bypass the lobby", recommended: `${LOBBY_WORD.EveryoneInCompanyExcludingGuests} or stricter`, level: "medium",
    title: "Anyone can bypass the meeting lobby",
    why: "Anyone with the link, also anonymous users, joins at once without an organizer letting them in.",
    change: `${MEETINGS}, Meeting join & lobby: set "Who can bypass the lobby" to "${LOBBY_WORD.EveryoneInCompanyExcludingGuests}" or stricter.`,
    read: (v) => readLobby(v.lobbyBypass),
  }),
  dialInBypass: entry({
    source: "meeting", setting: "People dialing in can bypass the lobby", recommended: SWITCH_WORD.off, level: "low",
    title: "Dial-in callers bypass the lobby",
    why: "Callers by phone join without an organizer letting them in, and their identity is only a phone number.",
    change: `${MEETINGS}, Meeting join & lobby: turn off "People dialing in can bypass the lobby".`,
    read: (v) => readSwitch(v.dialInBypass, false),
  }),
  externalControl: entry({
    source: "meeting", setting: "External participants can give or request control", recommended: SWITCH_WORD.off, level: "low",
    title: "External participants can take control of a shared screen",
    why: "A person outside the organization can ask for and get control of a shared screen and act on that computer.",
    change: `${MEETINGS}, Content sharing: turn off "External participants can give or request control".`,
    read: (v) => readSwitch(v.externalControl, false),
  }),
  recordingExpiry: entry({
    source: "meeting", setting: "Meeting recordings expire", recommended: "After a number of days", level: "low",
    title: "Meeting recordings never expire",
    why: "Recordings of every meeting stay in OneDrive and SharePoint with no end, also when nobody needs them.",
    change: `${MEETINGS}, Recording & transcription: turn on "Meetings automatically expire" and set a default expiration time.`,
    read: readRecording,
  }),
  securityReporting: entry({
    source: "messaging", setting: "Report a security concern", recommended: SWITCH_WORD.on, level: "low",
    title: "Users cannot report suspicious messages",
    why: "People cannot report a phishing or malicious message in Teams to the security team.",
    change: `${MESSAGING}: turn on "Report a security concern".`,
    read: (v) => readSwitch(v.securityReporting, true),
  }),
} satisfies Record<string, BaselineSetting>;

export type SettingKey = keyof typeof BASELINE;

/** The settings in table order. */
export const SETTING_KEYS = Object.keys(BASELINE) as SettingKey[];
