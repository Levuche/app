// A GitHub profile section (#1014): its profile read from GitHub's public API
// and kept on the section, what a save keeps, and what the page draws.
// Run with `npm test`; fetch is a stand-in, so nothing reaches GitHub. The
// profile is made up.
import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const {
  githubHeaders,
  githubMiss,
  readGitHubUser,
  readGitHubProfile,
  starsOnPage,
} = await import('./github-profile.ts');
const { githubProfileData, githubProfileShown } =
  await import('./github-profile-data.ts');
const { blockProblems, keepAppOwned, NOT_READ_YET, readyProps, savedProps } =
  await import('./blocks.ts');
const { linkChoices } = await import('./paste-link.ts');

const API = 'https://api.github.com';
const USER = {
  login: 'Ada-Example',
  name: 'Ada Example',
  avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4',
  bio: 'I make small tools.',
  followers: 1200,
  public_repos: 3,
};
const REPOS = [
  { stargazers_count: 40, fork: false },
  { stargazers_count: 2, fork: false },
  { stargazers_count: 900, fork: true },
];
const PICTURE =
  'https://app.levuche.com/files/0f8d6c1e-5b0a-4c55-9a3e-2b7f1d9c4e10';

function fakeFetch(answers: Record<string, unknown>) {
  const asked: string[] = [];
  const run = (async (input: string | URL | Request) => {
    const url = String(input);
    asked.push(url);
    if (!(url in answers)) return new Response('missing', { status: 404 });
    return new Response(JSON.stringify(answers[url]), {
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  }) as typeof fetch;
  return { run, asked };
}

const kept = (over: Record<string, unknown> = {}) => ({
  login: 'Ada-Example',
  name: 'Ada Example',
  avatarUrl: PICTURE,
  bio: 'I make small tools.',
  followers: 1200,
  publicRepos: 3,
  stars: 42,
  url: 'https://github.com/Ada-Example',
  ...over,
});

test('GitHub’s answer is read into what the section shows', () => {
  assert.deepEqual(readGitHubUser(USER), {
    login: 'Ada-Example',
    name: 'Ada Example',
    avatarUrl: 'https://avatars.githubusercontent.com/u/1?v=4',
    bio: 'I make small tools.',
    followers: 1200,
    publicRepos: 3,
    url: 'https://github.com/Ada-Example',
  });
  // A picture from anywhere but GitHub's pictures is left out.
  assert.equal(
    readGitHubUser({ ...USER, avatar_url: 'https://example.com/a.png' })
      ?.avatarUrl,
    null
  );
  assert.equal(readGitHubUser({ ...USER, followers: -1 }), null);
  assert.equal(readGitHubUser({ ...USER, login: 'no spaces' }), null);
  assert.equal(readGitHubUser({ message: 'Not Found' }), null);
  assert.equal(readGitHubUser(null), null);
});

test('stars add up the profile’s own repositories, not its forks', () => {
  assert.deepEqual(starsOnPage(REPOS), { stars: 42, count: 3 });
  assert.deepEqual(starsOnPage([]), { stars: 0, count: 0 });
  assert.equal(starsOnPage([{ fork: false }]), null);
  assert.equal(starsOnPage({}), null);
});

test('a profile is read from GitHub with its stars', async () => {
  const { run, asked } = fakeFetch({
    [`${API}/users/ada-example`]: USER,
    [`${API}/users/ada-example/repos?type=owner&per_page=100&page=1`]: REPOS,
  });
  const read = await readGitHubProfile('https://github.com/Ada-Example', {
    fetch: run,
  });
  assert.equal(read?.stars, 42);
  assert.equal(read?.followers, 1200);
  assert.equal(asked.length, 2);
});

test('stars are left out when GitHub won’t list the repositories', async () => {
  const { run } = fakeFetch({ [`${API}/users/ada-example`]: USER });
  const read = await readGitHubProfile('ada-example', { fetch: run });
  assert.ok(read);
  assert.equal(read.stars, undefined);
  // None by that name, or GitHub's limit reached.
  assert.equal(
    await readGitHubProfile('nobody', { fetch: fakeFetch({}).run }),
    null
  );
  assert.equal(
    await readGitHubProfile('https://example.com/ada', { fetch: run }),
    null
  );
});

type Seen = { url: string; auth: string | null; accept: string | null };

test('GitHub’s key goes to GitHub’s API alone, never on a redirect away', async () => {
  const seen: Seen[] = [];
  const run = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    seen.push({
      url,
      auth: headers.get('authorization'),
      accept: headers.get('accept'),
    });
    if (url === `${API}/users/ada-example`)
      return new Response(JSON.stringify({ ...USER, public_repos: 5000 }), {
        headers: { 'content-type': 'application/json' },
      });
    if (url.startsWith('https://elsewhere.example.org/'))
      return new Response('missing', { status: 404 });
    // A made-up redirect to another host.
    return new Response(null, {
      status: 302,
      headers: { location: 'https://elsewhere.example.org/users/ada' },
    });
  }) as typeof fetch;
  const read = await readGitHubProfile('ada-example', {
    fetch: run,
    token: 'test-key',
  });
  assert.equal(read?.login, 'Ada-Example');
  assert.equal(seen[0].auth, 'Bearer test-key');
  assert.equal(seen[0].accept, 'application/vnd.github+json');
  // Without a key, nothing is sent for one.
  assert.equal(githubHeaders(' ').Authorization, undefined);
  seen.length = 0;
  await readGitHubProfile('someone-else', { fetch: run, token: 'test-key' });
  assert.equal(seen.length, 2);
  assert.equal(seen[1].url, 'https://elsewhere.example.org/users/ada');
  assert.equal(seen[1].auth, null);
});

test('a refusal says why: no such profile, or GitHub’s limit', async () => {
  const refusing = (status: number) =>
    (async () => new Response('no', { status })) as typeof fetch;
  for (const [status, miss] of [
    [404, 'no-profile'],
    [403, 'limit'],
    [429, 'limit'],
    [500, 'unread'],
  ] as const) {
    let refused: number | undefined;
    const read = await readGitHubProfile('ada-example', {
      fetch: refusing(status),
      onRefused: (got) => void (refused = got),
    });
    assert.equal(read, null);
    assert.equal(githubMiss(refused), miss);
  }
  // No answer at all.
  assert.equal(githubMiss(undefined), 'unread');
});

test('a profile with many repositories counts no stars', async () => {
  const { run, asked } = fakeFetch({
    [`${API}/users/ada-example`]: { ...USER, public_repos: 5000 },
  });
  const read = await readGitHubProfile('ada-example', { fetch: run });
  assert.equal(read?.stars, undefined);
  assert.equal(asked.length, 1);
});

test('only a kept profile of the right shape counts', () => {
  assert.deepEqual(githubProfileData(kept()), kept());
  assert.ok(githubProfileData(kept({ avatarUrl: null, stars: undefined })));
  // Its picture is one of the site's own, never another site's.
  assert.equal(
    githubProfileData(kept({ avatarUrl: 'https://example.com/a.png' })),
    null
  );
  // Its address is GitHub's page for its name.
  assert.equal(
    githubProfileData(kept({ url: 'https://example.com/ada' })),
    null
  );
  assert.equal(githubProfileData(kept({ followers: '1200' })), null);
  assert.equal(githubProfileData('ada'), null);
});

test('the page shows the kept profile only while the link names it', () => {
  const props = {
    profile: 'https://github.com/ada-example',
    data: kept(),
    updatedAt: '2026-12-14T10:00:00.000Z',
  };
  const ready = readyProps('github-profile', props);
  assert.deepEqual(ready.missing, []);
  assert.deepEqual(ready.props.data, kept());
  assert.equal(ready.props.updatedAt, '2026-12-14T10:00:00.000Z');
  assert.deepEqual(githubProfileShown(props)?.data, kept());

  // Another profile's link: nothing shows until it's read again.
  const changed = { ...props, profile: 'https://github.com/someone-else' };
  assert.deepEqual(readyProps('github-profile', changed).missing, [
    NOT_READ_YET,
  ]);
  assert.equal(readyProps('github-profile', changed).props.data, undefined);
  assert.deepEqual(blockProblems('github-profile', changed), [
    'Choose Read the profile again, so the section shows it from GitHub.',
  ]);

  // No link yet: only the link is asked for.
  assert.deepEqual(readyProps('github-profile', {}).missing, [
    'GitHub profile',
  ]);
});

test('only the app writes the kept profile', () => {
  const stored = {
    profile: 'https://github.com/ada-example',
    data: kept(),
    updatedAt: '2026-12-14T10:00:00.000Z',
  };
  // A save that sends its own profile keeps the stored one.
  const sent = savedProps('github-profile', {
    profile: 'https://github.com/ada-example',
    data: kept({ followers: 9_999_999 }),
  });
  assert.ok(sent);
  assert.deepEqual(keepAppOwned('github-profile', sent, stored), stored);
  // And one that drops it doesn't take it away.
  assert.deepEqual(
    keepAppOwned(
      'github-profile',
      { profile: 'https://github.com/ada-example' },
      stored
    ),
    stored
  );
  // Another section keeps no data.
  assert.deepEqual(savedProps('text-block', { text: 'Hi', data: kept() }), {
    text: 'Hi',
  });
});

test('a pasted GitHub profile link offers a GitHub profile first', () => {
  const choices = linkChoices('https://github.com/ada-example');
  assert.equal(choices[0]?.type, 'github-profile');
  assert.deepEqual(choices[0]?.props, {
    profile: 'https://github.com/ada-example',
  });
  assert.ok(choices.some((choice) => choice.type === 'social-card'));
  // A repository is not a profile.
  assert.ok(
    !linkChoices('https://github.com/ada-example/tools').some(
      (choice) => choice.type === 'github-profile'
    )
  );
});
