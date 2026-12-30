// The five email tools, made up: what each answers to the calls in
// src/lib/email-tool-calls.ts, for the unit tests and for the app under the
// end-to-end tests (e2e/app-stand-in-web.mjs). Written from the tools' own
// documents. Never imported by the app: a deployed Worker can't reach it.
//
// How it answers goes by the words in the key or the address: a key with
// "wrong" isn't known, "readonly" may not add people, "busy" asks too much
// and "down" has trouble; an address with "left" unsubscribed there, "there"
// is on the list already, "receipts" is known to Mailchimp only from a shop,
// and "bad" isn't taken.

const HOSTS = [
  'api.kit.com',
  'connect.mailerlite.com',
  'a.klaviyo.com',
  'api.beehiiv.com',
];

/** Whether an address is one of the email tools', so it's never the real one. */
export const isEmailToolHost = (host) =>
  HOSTS.includes(host) || host.endsWith('.api.mailchimp.com');

export const LISTS = [
  { id: '101', name: 'Studio news' },
  { id: '102', name: 'Market days' },
];

const json = (body, status = 200, headers = {}) =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

/**
 * The tools with what they were asked. `lists` is what each account has;
 * `gone` makes the list that was picked go.
 */
export function standInEmailTools({ lists = LISTS } = {}) {
  /** @type {{ method: string, url: URL, headers: Headers, body: any }[]} */
  const calls = [];
  const settings = { lists, gone: false };

  async function answer(input, init = {}) {
    const url = new URL(String(input));
    if (!isEmailToolHost(url.host))
      throw new Error(`Not an email tool: ${url.host}`);
    const headers = new Headers(init.headers);
    const method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(String(init.body)) : null;
    calls.push({ method, url, headers, body });
    const key =
      headers.get('x-kit-api-key') ?? headers.get('authorization') ?? '';
    if (/wrong/.test(key)) return json({ errors: ['Not known'] }, 401);
    if (/busy/.test(key)) return json({}, 429, { 'retry-after': '1200' });
    if (/down/.test(key)) return json({}, 503);
    if (/silent/.test(key)) throw new Error('no answer');
    if (/moved/.test(key))
      return new Response(null, {
        status: 302,
        headers: { location: 'https://elsewhere.example.com/' },
      });
    if (method !== 'GET' && /readonly/.test(key))
      return json({ title: 'Forbidden' }, 403);
    if (url.host.endsWith('.api.mailchimp.com'))
      return mailchimp(method, url, body);
    if (url.host === 'api.kit.com') return kit(method, url, body);
    if (url.host === 'connect.mailerlite.com')
      return mailerlite(method, url, body);
    if (url.host === 'a.klaviyo.com') return klaviyo(method, url, body);
    return beehiiv(method, url, body);
  }

  const has = (id) =>
    !settings.gone && settings.lists.some((one) => one.id === String(id));

  function mailchimp(method, url, body) {
    if (url.pathname === '/3.0/') return json({ account_name: 'Clay studio' });
    if (url.pathname === '/3.0/lists') return json({ lists: settings.lists });
    const at = /^\/3\.0\/lists\/(\w+)\/members\/[0-9a-f]{32}$/.exec(
      url.pathname
    );
    if (method !== 'PUT' || !at) return json({ title: 'Not found' }, 404);
    if (!has(at[1])) return json({ title: 'Resource Not Found' }, 404);
    const email = body.email_address;
    if (/bad/.test(email)) return json({ title: 'Invalid Resource' }, 400);
    if (/forgotten/.test(email))
      return json({ title: 'Forgotten Email Not Subscribed' }, 400);
    return json({
      status:
        body.status ??
        (/left/.test(email)
          ? 'unsubscribed'
          : /there/.test(email)
            ? 'subscribed'
            : /receipts/.test(email)
              ? 'transactional'
              : body.status_if_new),
    });
  }

  function kit(method, url, body) {
    if (url.pathname === '/v4/account')
      return json({ account: { name: 'Clay studio' } });
    if (url.pathname === '/v4/forms')
      return json({
        forms: settings.lists.map((one) => ({ ...one, id: Number(one.id) })),
      });
    const email = body?.email_address ?? '';
    const subscriber = {
      id: 7,
      state: /left/.test(email) ? 'cancelled' : 'active',
    };
    if (method === 'POST' && url.pathname === '/v4/subscribers')
      return /bad/.test(email)
        ? json({ errors: ['Email address is invalid'] }, 422)
        : json({ subscriber }, /left|there/.test(email) ? 200 : 201);
    const at = /^\/v4\/forms\/(\d+)\/subscribers$/.exec(url.pathname);
    if (method !== 'POST' || !at || !has(at[1]))
      return json({ errors: ['Not Found'] }, 404);
    return json({ subscriber }, /there/.test(email) ? 200 : 201);
  }

  function mailerlite(method, url, body) {
    if (url.pathname === '/api/groups') return json({ data: settings.lists });
    const at = /^\/api\/subscribers\/(.+)$/.exec(url.pathname);
    if (method === 'GET' && at) {
      const email = decodeURIComponent(at[1]);
      return /left|there/.test(email)
        ? json({
            data: { status: /left/.test(email) ? 'unsubscribed' : 'active' },
          })
        : json({ message: 'Resource not found.' }, 404);
    }
    if (method !== 'POST') return json({}, 404);
    const { email } = body;
    if (!body.groups.every(has))
      return json({ errors: { 'groups.0': ['Not valid.'] } }, 422);
    if (/bad/.test(email))
      return json({ errors: { email: ['Not valid.'] } }, 422);
    if (/left/.test(email))
      return body.status === 'active'
        ? json({ data: { status: 'unsubscribed' } })
        : json({ message: 'The given data was invalid.', errors: {} }, 422);
    return json(
      { data: { status: body.status ?? 'active' } },
      /there/.test(email) ? 200 : 201
    );
  }

  function klaviyo(method, url, body) {
    if (url.pathname === '/api/accounts')
      return json({
        data: [
          {
            attributes: {
              contact_information: { organization_name: 'Clay studio' },
            },
          },
        ],
      });
    if (url.pathname === '/api/lists') {
      // One at a time, with where the next one starts.
      const from = Number(url.searchParams.get('page[cursor]') ?? 0);
      const one = settings.lists[from];
      return json({
        data: one ? [{ id: one.id, attributes: { name: one.name } }] : [],
        links: {
          next:
            from + 1 < settings.lists.length
              ? `https://elsewhere.example.com/api/lists?page%5Bcursor%5D=${from + 1}`
              : null,
        },
      });
    }
    const list = /^\/api\/lists\/(\w+)$/.exec(url.pathname);
    if (list)
      return has(list[1])
        ? json({
            data: {
              id: list[1],
              attributes: {
                opt_in_process:
                  list[1] === '102' ? 'double_opt_in' : 'single_opt_in',
              },
            },
          })
        : json({ errors: [] }, 404);
    if (url.pathname === '/api/profiles') {
      const email = /^equals\(email,"(.*)"\)$/.exec(
        url.searchParams.get('filter') ?? ''
      )?.[1];
      if (!email || !/left|there|held/.test(email)) return json({ data: [] });
      return json({
        data: [
          {
            type: 'profile',
            attributes: {
              subscriptions: {
                email: {
                  marketing: {
                    consent: /left/.test(email)
                      ? 'UNSUBSCRIBED'
                      : /held/.test(email)
                        ? 'NEVER_SUBSCRIBED'
                        : 'SUBSCRIBED',
                    suppression: /held/.test(email)
                      ? [{ reason: 'USER_SUPPRESSED' }]
                      : [],
                    list_suppressions: [],
                  },
                },
              },
            },
          },
        ],
      });
    }
    if (
      method === 'POST' &&
      url.pathname === '/api/profile-subscription-bulk-create-jobs'
    ) {
      if (!has(body.data.relationships.list.data.id))
        return json({ errors: [] }, 404);
      return /bad/.test(body.data.attributes.profiles.data[0].attributes.email)
        ? json({ errors: [] }, 400)
        : json(null, 202);
    }
    return json({ errors: [] }, 404);
  }

  function beehiiv(method, url, body) {
    if (url.pathname === '/v2/publications')
      return json({
        data: settings.lists.map((one) => ({
          ...one,
          organization_name: 'Clay studio',
        })),
      });
    const at = /^\/v2\/publications\/([\w-]+)\/subscriptions$/.exec(
      url.pathname
    );
    if (method !== 'POST' || !at || !has(at[1])) return json({}, 404);
    if (/bad/.test(body.email)) return json({}, 400);
    return json({
      data: {
        status:
          /left/.test(body.email) && !body.reactivate_existing
            ? 'inactive'
            : 'validating',
      },
    });
  }

  return { calls, settings, fetchFn: answer };
}
