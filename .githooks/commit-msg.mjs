// commit-msg: refuses a commit message that credits an assistant or carries its session id.
// The rule: no assistant or AI-vendor names in commits, no AI co-author trailers (rules/core.md,
// docs/07 §2). Enforced here because the rule alone did not hold: seven commits of this repo
// carried such a trailer (self-audit, 17 Nov 2026).
//
// Git runs `.githooks/commit-msg` (one line: node this file "$1") once `core.hooksPath` points
// at `.githooks` (`git config core.hooksPath .githooks`, once per clone).
// Exit 1 refuses the commit; any error of the hook itself exits 0 so it never blocks on its own bug.
// check_project: assistant names allowed (this file enforces the rule).
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const RULES = [
  /^co-authored-by:.*\b(claude|anthropic|copilot|codex|chatgpt|openai|gemini)\b/im,
  /^claude-session:/im,
  /generated with \[?(claude|copilot|codex|chatgpt)/i,
];

// The offending lines of a message, comments (git's `#` lines) left out.
export function offending(text) {
  const lines = String(text).split(/\r?\n/).filter((l) => !l.startsWith('#'));
  return lines.filter((l) => RULES.some((re) => re.test(l)));
}

// A message that is only a vague word says nothing about the change (rules/core.md "commit messages
// describe the change"). The same words the project audit reports (check_project.py VAGUE_MESSAGES):
// two projects' audits found one each, after it was pushed and could no longer be fixed (28 Nov 2026).
export const VAGUE = new Set(['bug fix', 'updated', 'update', 'fix', 'wip']);
export function vague(text) {
  const body = String(text).split(/\r?\n/).filter((l) => !l.startsWith('#')).join('\n').trim().toLowerCase();
  return VAGUE.has(body);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  try {
    const text = fs.readFileSync(process.argv[2], 'utf8');
    if (vague(text)) {
      console.error(`commit-msg: "${text.trim()}" says nothing about the change (rules/core.md): say what changed and why.`);
      process.exit(1);
    }
    const bad = offending(text);
    if (bad.length) {
      console.error('commit-msg: no assistant credit or session trailer in commits (rules/core.md):');
      bad.forEach((l) => console.error(`  ${l}`));
      console.error('Remove the line(s) and commit again.');
      process.exit(1);
    }
  } catch (err) {
    console.error(`commit-msg: hook error, commit allowed: ${err && err.message}`);
  }
}
