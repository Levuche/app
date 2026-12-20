#!/usr/bin/env node
/* global console, process */
/*
 * Puts the shared Levuche skills in this repo's .claude/skills, so Claude Code
 * lists them in a session started here (design#100).
 *
 * The shared skills live only in Levuche/design. A session in this repo saw
 * only this repo's own skills, so it worked without the design rules unless
 * it read them by hand. This copies each shared skill from Levuche/design
 * into .claude/skills/<name>. The copies are git-ignored and replaced on
 * every run: edit a shared skill in Levuche/design, never here.
 *
 * Where it reads them from, first that exists:
 * 1. LEVUCHE_DESIGN_DIR, a Levuche/design checkout;
 * 2. ../design, a checkout beside this repo (pulled first when it's on
 *    `main` with nothing changed);
 * 3. .claude/.design-cache, a shallow clone this script keeps up to date.
 *
 * Runs on its own (`npm run skills`) and as the SessionStart hook in
 * .claude/settings.json (`--hook`). As a hook it never fails the session:
 * whatever goes wrong, it says so and the repo's own skills still load.
 * The same file is in app, ui, website and kit: keep them alike.
 */
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOOK = process.argv.includes('--hook');
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKILLS = join(REPO, '.claude', 'skills');
const MANIFEST = join(SKILLS, '.shared-skills.json');
const CACHE = join(REPO, '.claude', '.design-cache');
const DESIGN_URL = 'https://github.com/Levuche/design';
// The design repo's own skills stay there; every other one is shared.
const OWN_PREFIX = 'design-';

const notes = [];

function git(args, cwd, timeout = 30_000) {
  return execFileSync('git', args, {
    cwd,
    timeout,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

const hasSkills = (dir) =>
  existsSync(join(dir, '.claude', 'skills', 'levuche-skills', 'SKILL.md'));

/** Brings a checkout beside this repo up to date, only when that's safe. */
function pullBeside(dir) {
  try {
    const branch = git(['rev-parse', '--abbrev-ref', 'HEAD'], dir);
    const changed = git(['status', '--porcelain'], dir);
    if (branch !== 'main' || changed) {
      notes.push(
        `../design is on ${branch}${changed ? ' with changes' : ''}, so its skills were copied as they are, not pulled.`
      );
      return;
    }
    git(['pull', '--ff-only', '--quiet'], dir);
  } catch {
    notes.push('../design could not be pulled, so its skills may be old.');
  }
}

/** The shallow clone this script keeps, made or brought up to date. */
function cacheClone() {
  try {
    if (existsSync(join(CACHE, '.git'))) {
      git(['fetch', '--depth', '1', '--quiet', 'origin', 'main'], CACHE);
      git(['reset', '--hard', '--quiet', 'origin/main'], CACHE);
    } else {
      rmSync(CACHE, { recursive: true, force: true });
      mkdirSync(dirname(CACHE), { recursive: true });
      git(
        ['clone', '--depth', '1', '--quiet', DESIGN_URL, CACHE],
        REPO,
        90_000
      );
    }
  } catch {
    notes.push(
      `Levuche/design could not be fetched${existsSync(join(CACHE, '.git')) ? ', so the copies from the last run are used' : ''}.`
    );
  }
  return hasSkills(CACHE) ? CACHE : undefined;
}

function designDir() {
  const named = process.env.LEVUCHE_DESIGN_DIR;
  if (named && hasSkills(resolve(named))) return resolve(named);
  const beside = resolve(REPO, '..', 'design');
  if (hasSkills(beside)) {
    pullBeside(beside);
    return beside;
  }
  return cacheClone();
}

function readManifest() {
  try {
    const names = JSON.parse(readFileSync(MANIFEST, 'utf8')).skills;
    return Array.isArray(names) ? names : [];
  } catch {
    return [];
  }
}

function sync() {
  const design = designDir();
  if (!design) {
    notes.push(
      `No shared skills were copied. Read them in ${DESIGN_URL}/tree/main/.claude/skills.`
    );
    return [];
  }
  const from = join(design, '.claude', 'skills');
  const before = new Set(readManifest());
  mkdirSync(SKILLS, { recursive: true });
  // Take away the copies from the last run, so a skill removed or renamed
  // in design goes from here too. This repo's own skills are never in it.
  for (const name of before) {
    if (/^[\w.-]+$/.test(name)) {
      rmSync(join(SKILLS, name), { recursive: true, force: true });
    }
  }
  const copied = [];
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const name = entry.name;
    if (!entry.isDirectory() || name.startsWith(OWN_PREFIX)) continue;
    if (!existsSync(join(from, name, 'SKILL.md'))) continue;
    const to = join(SKILLS, name);
    // A skill of this repo's own with the same name wins over the copy.
    if (existsSync(to)) {
      notes.push(`.claude/skills/${name} is this repo's own, so it was kept.`);
      continue;
    }
    cpSync(join(from, name), to, { recursive: true });
    copied.push(name);
  }
  let commit = '';
  try {
    commit = git(['rev-parse', '--short', 'HEAD'], design);
  } catch {
    // A design folder that isn't a git checkout still has its skills.
  }
  writeFileSync(
    MANIFEST,
    `${JSON.stringify({ from: DESIGN_URL, commit, skills: copied.sort() }, null, 2)}\n`
  );
  return copied;
}

let copied = [];
try {
  copied = sync();
} catch (error) {
  notes.push(`Copying the shared skills failed: ${error.message}`);
}

const summary = copied.length
  ? `Shared Levuche skills from Levuche/design are in .claude/skills (${copied.join(', ')}). They are copies: change a shared skill in Levuche/design, in a PR into main.`
  : 'The shared Levuche skills are not in .claude/skills.';
console.log([summary, ...notes].join('\n'));
if (!HOOK && copied.length === 0) process.exitCode = 1;
