// The product tools (product-tools.ts, #787) against a local D1 with the real
// migrations and Buildbase's seller routes in memory: an owner or admin's
// agent drafts a download, its price, a file and a release and picks it in a
// selling section, and none of it goes on sale. Files come from a stand-in
// fetch, never the web. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { IWorkspace, ScopedActions } from '@buildbase/sdk';
import { McpToolError } from '@buildbase/sdk/mcp';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import '../../test/load-ui.ts';
import {
  type SellerItemsApi,
  SellerApiError,
} from '../selling/seller-items.ts';
import { migratedD1 } from '../../test/d1.ts';

const { siteStore } = await import('../db.ts');
const { setSellingAllowed } = await import('../selling/switches.ts');
const { loadSaleCard } = await import('../selling/sale-card-load.ts');
const {
  getProduct,
  listProducts,
  pickProductTool,
  prepareRelease,
  saveProduct,
  uploadProductFile,
  fileTypeOf,
  MAX_LINK_FILE_BYTES,
} = await import('./product-tools.ts');

const dir = mkdtempSync(join(tmpdir(), 'levuche-products-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

/** An owner's page in the pilot, an editor's, and one outside the pilot. */
const MINE = 'a'.repeat(24);
const EDITING = 'b'.repeat(24);
const NOT_PILOT = 'c'.repeat(24);
const SELL = 'workspace:selling:manage';

const workspace = {
  get: async (id: string) => ({ _id: id, name: id }) as IWorkspace,
  permissions: async (id: string) => ({
    role: id === EDITING ? 'editor' : 'admin',
    isOwner: id !== EDITING,
    permissions:
      id === EDITING
        ? ['app:site:edit', 'app:site:publish']
        : ['app:site:edit', 'app:site:publish', SELL],
  }),
} as unknown as ScopedActions['workspace'];

type Fields = Record<string, unknown>;

/** Buildbase's seller routes in memory, with what each call was sent. */
function fakeSeller() {
  const items = new Map<string, Fields>();
  const releases: Fields[] = [];
  const sent: { what: string; body?: unknown }[] = [];
  let next = 0;
  const id = () => (++next).toString(16).padStart(24, 'e');
  let finalizing = 0;
  let refuseNext = false;
  const api: SellerItemsApi = {
    async list(ws, query) {
      sent.push({ what: 'list', body: query });
      return [...items.values()].filter(
        (item) =>
          (item.seller as { subject: { id: string } }).subject.id === ws &&
          (!query.status || item.status === query.status) &&
          (!query.typeKey || item.typeKey === query.typeKey)
      );
    },
    async get(ws, itemId) {
      const item = items.get(itemId);
      return item &&
        (item.seller as { subject: { id: string } }).subject.id === ws
        ? structuredClone(item)
        : null;
    },
    async create(ws, body) {
      sent.push({ what: 'create', body });
      if ([...items.values()].some((one) => one.slug === body.slug))
        throw new SellerApiError('a new item', 409, 'ITEM_SLUG_TAKEN');
      const item = {
        ...body,
        _id: id(),
        status: 'draft',
        seller: { subject: { type: 'workspace', id: ws } },
      };
      items.set(item._id, item);
      return structuredClone(item);
    },
    async update(ws, itemId, body) {
      sent.push({ what: 'update', body });
      const item = items.get(itemId);
      if (!item) throw new SellerApiError('an item change', 404);
      if (item.status !== 'draft')
        throw new SellerApiError('an item change', 409, 'ITEM_STATE_CONFLICT');
      const saved = {
        ...body,
        _id: itemId,
        typeKey: item.typeKey,
        status: item.status,
        seller: item.seller,
      };
      items.set(itemId, saved);
      return structuredClone(saved);
    },
    async startUpload(ws, file) {
      sent.push({ what: 'startUpload', body: file });
      return {
        uploadId: `up${next}`,
        url: 'https://storage.buildbase.app/put',
        method: 'PUT',
        headers: { 'content-type': file.contentType },
        maxBytes: 100 * 1024 * 1024,
      };
    },
    async sendUpload(target, bytes) {
      sent.push({ what: 'sendUpload', body: bytes.length });
    },
    async completeUpload(ws, uploadId) {
      sent.push({ what: 'complete', body: uploadId });
      if (refuseNext) {
        refuseNext = false;
        throw new SellerApiError('a finished upload', 400, 'INVALID_UPLOAD');
      }
      if (finalizing > 0) {
        finalizing -= 1;
        throw new SellerApiError('a finished upload', 409, 'UPLOAD_FINALIZING');
      }
      const start = sent.findLast((one) => one.what === 'startUpload')
        ?.body as { name: string; size: number; contentType: string };
      return {
        _id: id(),
        name: start.name,
        size: start.size,
        mimeType: start.contentType,
        scan: 'pending',
      };
    },
    async releases(ws, seriesId) {
      return releases.filter((one) => one.seriesId === seriesId);
    },
    async createRelease(ws, body) {
      sent.push({ what: 'createRelease', body });
      // As Buildbase answers it (its ReleaseView): the files, never the
      // `fileIds` it was sent (#1039).
      const { fileIds, ...words } = body;
      const release = {
        ...words,
        _id: id(),
        status: 'draft',
        files: fileIds.map((fileId) => ({
          _id: fileId,
          name: 'glaze.pdf',
          size: 10,
          mimeType: 'application/pdf',
          scan: 'clean',
        })),
      };
      releases.push(release);
      return release;
    },
  };
  return {
    api,
    items,
    sent,
    finalizeFor(times: number) {
      finalizing = times;
    },
    refuseNextUpload() {
      refuseNext = true;
    },
  };
}

let seller = fakeSeller();
let files: Record<string, () => Response> = {};

const fileFetch = (async (url: string | URL | Request) => {
  const make = files[String(url)];
  return make ? make() : new Response('no', { status: 404 });
}) as typeof fetch;

const ctx = () =>
  ({
    bb: { workspace } as unknown as ScopedActions,
    auth: {
      sessionId: 's1',
      userId: 'u1',
      scopes: ['sites:read', 'sites:edit'],
      claims: { client_id: 'c1' },
    },
    custom: { db, products: seller.api, fileFetch },
  }) as never;

const call = async <T>(
  tool: { execute: (input: never, ctx: never) => unknown },
  input: unknown
) => (await tool.execute(input as never, ctx())) as T;

async function fails(
  tool: { execute: (input: never, ctx: never) => unknown },
  input: unknown,
  code: string
) {
  await assert.rejects(
    async () => tool.execute(input as never, ctx()),
    (error: unknown) => error instanceof McpToolError && error.code === code
  );
}

const was = process.env.SELLING;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
  for (const [ws, handle] of [
    [MINE, 'mayasells'],
    [EDITING, 'mayaedits'],
    [NOT_PILOT, 'mayawaits'],
  ]) {
    assert.ok(await siteStore(db, { workspaceId: ws }).create(handle));
    const site = await siteStore(db, { workspaceId: ws }).current();
    assert.ok(site);
    // New pages may sell; staff turned selling off for this one.
    if (ws === NOT_PILOT)
      assert.ok(await setSellingAllowed(db, site.id, false, 'staff-test'));
  }
  process.env.SELLING = 'on';
});

after(async () => {
  if (was === undefined) delete process.env.SELLING;
  else process.env.SELLING = was;
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const FIXED = { mode: 'fixed', currency: 'usd', amount: 1200 };

test('only an owner or admin, on a page that sells, works on products', async () => {
  seller = fakeSeller();
  await fails(listProducts, { site_id: EDITING }, 'forbidden');
  await fails(
    saveProduct,
    { site_id: EDITING, title: 'Guide', price: FIXED },
    'forbidden'
  );
  await fails(listProducts, { site_id: NOT_PILOT }, 'not_available');
  await fails(
    saveProduct,
    { site_id: NOT_PILOT, title: 'Guide', price: FIXED },
    'not_available'
  );
  await fails(listProducts, { site_id: 'f'.repeat(24) }, 'not_found');
  assert.deepEqual(
    seller.sent.filter((one) => one.what !== 'list'),
    [],
    'Buildbase was never asked to change anything'
  );
});

test('save_product makes a draft download and changes only drafts', async () => {
  seller = fakeSeller();
  const made = await call<{
    product: { product_id: string; status: string; slug: string };
    on_sale: boolean;
    line: string;
  }>(saveProduct, {
    site_id: MINE,
    title: 'Pottery Guide',
    summary: 'Twelve glazes.',
    price: FIXED,
  });
  assert.equal(made.on_sale, false);
  assert.match(made.line, /isn’t on sale/);
  assert.equal(made.product.status, 'draft');
  assert.equal(made.product.slug, 'pottery-guide');
  assert.deepEqual(seller.sent.at(-1), {
    what: 'create',
    body: {
      typeKey: 'download',
      title: 'Pottery Guide',
      slug: 'pottery-guide',
      summary: 'Twelve glazes.',
      variants: [
        {
          id: 'standard',
          prices: [
            { id: 'price', currency: 'usd', mode: 'fixed', amount: 1200 },
          ],
          stock: { mode: 'none' },
        },
      ],
    },
  });

  // A buyer-chosen price, kept under the price's id.
  const id = made.product.product_id;
  const changed = await call<{
    product: { price: Fields; title: string };
  }>(saveProduct, {
    site_id: MINE,
    product_id: id,
    price: { mode: 'pwyw', currency: 'usd', minimum: 500, suggested: 900 },
  });
  assert.deepEqual(changed.product.price, {
    mode: 'pwyw',
    currency: 'usd',
    minimum: 500,
    suggested: 900,
    maximum: null,
  });
  assert.equal(changed.product.title, 'Pottery Guide');
  const update = seller.sent.at(-1)?.body as Fields;
  for (const key of ['_id', 'status', 'seller', 'typeKey'])
    assert.equal(key in update, false, `${key} isn’t sent back`);

  // Prices a page can't show, and words past Buildbase's limits.
  for (const price of [
    { mode: 'fixed', currency: 'usd', amount: 0 },
    { mode: 'fixed', currency: 'USD', amount: 100 },
    { mode: 'pwyw', currency: 'usd', minimum: 500, suggested: 100 },
    { mode: 'pwyw', currency: 'usd', minimum: 500, maximum: 100 },
    { mode: 'free', currency: 'usd', amount: 100 },
    { mode: 'fixed', currency: 'usd', amount: 100, minimum: 5 },
  ])
    await fails(
      saveProduct,
      { site_id: MINE, title: 'Bad', price },
      'invalid_arguments'
    );
  await fails(
    saveProduct,
    { site_id: MINE, title: 'No price' },
    'invalid_arguments'
  );
  await fails(
    saveProduct,
    { site_id: MINE, title: 'x'.repeat(101), price: FIXED },
    'invalid_arguments'
  );
  await fails(
    saveProduct,
    { site_id: MINE, title: 'Slug', slug: 'Not A Slug', price: FIXED },
    'invalid_arguments'
  );
  // A slug another product has.
  await fails(
    saveProduct,
    { site_id: MINE, title: 'Pottery guide!', price: FIXED },
    'conflict'
  );

  // A product that is out is the creator's to change.
  seller.items.get(id)!.status = 'published';
  await fails(
    saveProduct,
    { site_id: MINE, product_id: id, title: 'New' },
    'forbidden'
  );
  // Another workspace's item, or one that isn't a download, isn't found.
  seller.items.set('9'.repeat(24), {
    _id: '9'.repeat(24),
    typeKey: 'download',
    status: 'draft',
    seller: { subject: { type: 'workspace', id: EDITING } },
  });
  await fails(
    getProduct,
    { site_id: MINE, product_id: '9'.repeat(24) },
    'not_found'
  );

  const { products } = await call<{ products: Fields[] }>(listProducts, {
    site_id: MINE,
  });
  assert.deepEqual(
    products.map((one) => [one.product_id, one.status, one.has_files]),
    [[id, 'published', false]]
  );
});

test('upload_product_file copies public https files of a download’s kind', async () => {
  seller = fakeSeller();
  const pdf = new TextEncoder().encode('%PDF-1.7 guide');
  files = {
    'https://cdn.creator.com/guide.pdf': () =>
      new Response(pdf, { headers: { 'content-type': 'application/pdf' } }),
    'https://cdn.creator.com/moved': () =>
      new Response(null, {
        status: 302,
        headers: { location: 'http://cdn.creator.com/guide.pdf' },
      }),
    'https://cdn.creator.com/inside': () =>
      new Response(null, {
        status: 302,
        headers: { location: 'https://10.0.0.1/guide.pdf' },
      }),
    'https://cdn.creator.com/huge.zip': () =>
      new Response('x', {
        headers: {
          'content-type': 'application/zip',
          'content-length': String(MAX_LINK_FILE_BYTES + 1),
        },
      }),
    'https://cdn.creator.com/page.pdf': () =>
      new Response('<html>', { headers: { 'content-type': 'text/html' } }),
  };
  const got = await call<{ file: Fields }>(uploadProductFile, {
    site_id: MINE,
    file_name: 'guide.pdf',
    url: 'https://cdn.creator.com/guide.pdf',
  });
  assert.equal(got.file.name, 'guide.pdf');
  assert.equal(got.file.size, pdf.length);
  assert.equal(got.file.type, 'application/pdf');
  assert.deepEqual(
    seller.sent.map((one) => one.what),
    ['startUpload', 'sendUpload', 'complete']
  );

  for (const url of [
    'http://cdn.creator.com/guide.pdf',
    'https://localhost/guide.pdf',
    'https://10.0.0.1/guide.pdf',
    'https://cdn.creator.com:8443/guide.pdf',
  ])
    await fails(
      uploadProductFile,
      { site_id: MINE, file_name: 'guide.pdf', url },
      'invalid_arguments'
    );
  // A redirect to http or to a private address is never followed.
  for (const url of [
    'https://cdn.creator.com/moved',
    'https://cdn.creator.com/inside',
  ])
    await fails(
      uploadProductFile,
      { site_id: MINE, file_name: 'guide.pdf', url },
      'fetch_failed'
    );
  await fails(
    uploadProductFile,
    {
      site_id: MINE,
      file_name: 'all.zip',
      url: 'https://cdn.creator.com/huge.zip',
    },
    'too_big'
  );
  // Not what its name says, or not a kind a download holds.
  await fails(
    uploadProductFile,
    {
      site_id: MINE,
      file_name: 'page.pdf',
      url: 'https://cdn.creator.com/page.pdf',
    },
    'invalid_file'
  );
  await fails(
    uploadProductFile,
    { site_id: MINE, file_name: 'setup.exe', content_base64: btoa('MZ') },
    'invalid_file'
  );
  // Buildbase reads the bytes and refuses: said as the file, not as an outage.
  seller.refuseNextUpload();
  await assert.rejects(
    async () =>
      uploadProductFile.execute(
        {
          site_id: MINE,
          file_name: 'prices.csv',
          content_base64: btoa('<html></html>'),
        } as never,
        ctx()
      ),
    (error: unknown) =>
      error instanceof McpToolError &&
      error.code === 'invalid_file' &&
      /isn’t what its name says/.test(error.message)
  );
  await fails(
    uploadProductFile,
    { site_id: MINE, file_name: 'a/b.pdf', content_base64: btoa('x') },
    'invalid_arguments'
  );
  await fails(
    uploadProductFile,
    {
      site_id: MINE,
      file_name: 'guide.pdf',
      url: 'https://cdn.creator.com/guide.pdf',
      content_base64: btoa('x'),
    },
    'invalid_arguments'
  );
  // Too big to send: the answer names where the creator uploads it.
  await assert.rejects(
    async () =>
      uploadProductFile.execute(
        {
          site_id: MINE,
          file_name: 'big.txt',
          content_base64: 'A'.repeat(2 * 1024 * 1024 * 1.4),
        } as never,
        ctx()
      ),
    (error: unknown) =>
      error instanceof McpToolError && /\/selling\/products/.test(error.message)
  );

  // Sent as base64, still being checked: finished with upload_id.
  seller = fakeSeller();
  seller.finalizeFor(3);
  const waiting = await call<{ upload_id: string; state: string }>(
    uploadProductFile,
    {
      site_id: MINE,
      file_name: 'notes.txt',
      content_base64: btoa('Glaze notes'),
    }
  );
  assert.equal(waiting.state, 'checking');
  const done = await call<{ file: Fields }>(uploadProductFile, {
    site_id: MINE,
    upload_id: waiting.upload_id,
  });
  assert.equal(done.file.type, 'text/plain');
});

test('prepare_release sets up a draft’s files and makes a draft release', async () => {
  seller = fakeSeller();
  const made = await call<{ product: { product_id: string } }>(saveProduct, {
    site_id: MINE,
    title: 'Glaze pack',
    price: FIXED,
  });
  const id = made.product.product_id;
  const fileId = 'd'.repeat(24);
  const answer = await call<{ release: Fields; line: string }>(prepareRelease, {
    site_id: MINE,
    product_id: id,
    version: '1.0',
    notes: 'First release.',
    file_ids: [fileId, fileId],
  });
  assert.deepEqual(answer.release.status, 'draft');
  assert.equal(answer.release.files, 1);
  assert.match(answer.line, /creator publishes/);
  const benefits = seller.items.get(id)!.benefits as Fields[];
  assert.deepEqual(benefits, [
    {
      id: 'files',
      kind: 'file',
      title: 'Glaze pack',
      seriesId: `levuche-${id}`,
      updatePolicy: 'latest',
    },
  ]);
  assert.deepEqual(seller.sent.at(-1), {
    what: 'createRelease',
    body: {
      seriesId: `levuche-${id}`,
      version: '1.0',
      notes: 'First release.',
      fileIds: [fileId],
    },
  });
  // get_product lists it; nothing was published.
  const read = await call<{
    product: { releases: Fields[]; has_files: boolean };
  }>(getProduct, { site_id: MINE, product_id: id });
  assert.equal(read.product.has_files, true);
  assert.deepEqual(
    read.product.releases.map(({ status, files }) => ({ status, files })),
    [{ status: 'draft', files: 1 }]
  );

  // A product that is out with no files: the creator's to set up.
  const out = await call<{ product: { product_id: string } }>(saveProduct, {
    site_id: MINE,
    title: 'Out already',
    price: FIXED,
  });
  seller.items.get(out.product.product_id)!.status = 'published';
  await fails(
    prepareRelease,
    {
      site_id: MINE,
      product_id: out.product.product_id,
      version: '1.0',
      file_ids: [fileId],
    },
    'forbidden'
  );
  await fails(
    prepareRelease,
    { site_id: MINE, product_id: id, version: '', file_ids: [fileId] },
    'invalid_arguments'
  );
  await fails(
    prepareRelease,
    { site_id: MINE, product_id: id, version: '2', file_ids: [] },
    'invalid_arguments'
  );
});

test('pick_product shows a draft product in a draft selling section, not on sale', async () => {
  seller = fakeSeller();
  const store = siteStore(db, { workspaceId: MINE });
  const site = await store.current();
  assert.ok(site);
  const [home] = await store.pages(site.id);
  const section = await store.addBlock(home.id, 'featured-pack', {});
  const plain = await store.addBlock(home.id, 'text', { text: 'Hi' });
  assert.ok(section && plain);
  const made = await call<{ product: { product_id: string } }>(saveProduct, {
    site_id: MINE,
    title: 'Glaze pack',
    summary: 'Six made-up glazes.',
    price: FIXED,
  });
  const id = made.product.product_id;
  const since = new Date().toISOString();
  await new Promise((done) => setTimeout(done, 5));

  const picked = await call<Fields>(pickProductTool, {
    site_id: MINE,
    section_id: section.id,
    product_id: id,
  });
  assert.equal(picked.on_sale, false);
  assert.equal(picked.product_status, 'draft');
  assert.equal(picked.title_filled, 'Glaze pack');
  assert.equal(picked.detail_filled, 'Six made-up glazes.');
  const [saved] = (await store.blocks(home.id)).filter(
    (one) => one.id === section.id
  );
  assert.deepEqual(saved.props.sell, {
    itemId: id,
    variantId: 'standard',
    priceId: 'price',
  });
  assert.equal(saved.props.title, 'Glaze pack');
  // Its line is the product's summary (#1038).
  assert.equal(saved.props.detail, 'Six made-up glazes.');
  // No price is typed into the section: it is the item's.
  assert.equal('price' in saved.props, false);
  const changes = await store.agentChanges(site.id, since);
  assert.deepEqual(
    changes.map((one) => [one.blockId, one.action]),
    [[section.id, 'changed']]
  );

  // Its sale card says it's a draft, not gone.
  const card = await loadSaleCard({
    db,
    workspaceId: MINE,
    siteId: site.id,
    block: saved,
    sources: {
      item: async () => null,
      feeRule: async () => null,
      termsVersions: () => [],
      shipping: async () => null,
    },
    isDraft: async (itemId) =>
      (await seller.api.get(MINE, itemId))?.status === 'draft',
    env: {},
  });
  assert.deepEqual(card, { missing: 'product-draft' });

  // Taken off again.
  await call(pickProductTool, {
    site_id: MINE,
    section_id: section.id,
    product_id: null,
  });
  const [cleared] = (await store.blocks(home.id)).filter(
    (one) => one.id === section.id
  );
  assert.equal('sell' in cleared.props, false);

  // Not a selling section, a product with no price a page can show, an
  // editor without `sell`: refused, nothing written.
  await fails(
    pickProductTool,
    { site_id: MINE, section_id: plain.id, product_id: id },
    'invalid_arguments'
  );
  seller.items.get(id)!.variants = [
    {
      id: 'standard',
      prices: [{ id: 'price', currency: 'usd', mode: 'free' }],
      stock: { mode: 'none' },
    },
  ];
  await fails(
    pickProductTool,
    { site_id: MINE, section_id: section.id, product_id: id },
    'invalid_arguments'
  );
  await fails(
    pickProductTool,
    { site_id: EDITING, section_id: section.id, product_id: id },
    'forbidden'
  );

  // A Tip jar's tip product is the creator's to pick (#361): refused, and
  // the section is left as it was.
  const jar = await store.addBlock(home.id, 'tip-jar', {});
  assert.ok(jar);
  await fails(
    pickProductTool,
    { site_id: MINE, section_id: jar.id, product_id: id },
    'invalid_arguments'
  );
  const [untouched] = (await store.blocks(home.id)).filter(
    (one) => one.id === jar.id
  );
  assert.equal('sell' in untouched.props, false);

  // Nor a Service's (#348).
  const service = await store.addBlock(home.id, 'service-card', {});
  assert.ok(service);
  await fails(
    pickProductTool,
    { site_id: MINE, section_id: service.id, product_id: id },
    'invalid_arguments'
  );
});

test('pick_product puts a free product in a Free download section, and only there (#365)', async () => {
  seller = fakeSeller();
  const store = siteStore(db, { workspaceId: MINE });
  const site = await store.current();
  assert.ok(site);
  const [home] = await store.pages(site.id);
  const free = await store.addBlock(home.id, 'lead-magnet', {});
  const featured = await store.addBlock(home.id, 'featured-pack', {});
  assert.ok(free && featured);
  const gift = (
    await call<{ product: { product_id: string } }>(saveProduct, {
      site_id: MINE,
      title: 'Free glaze chart',
      price: { mode: 'free', currency: 'usd' },
    })
  ).product.product_id;
  const paid = (
    await call<{ product: { product_id: string } }>(saveProduct, {
      site_id: MINE,
      title: 'Glaze pack',
      price: FIXED,
    })
  ).product.product_id;

  const picked = await call<Fields>(pickProductTool, {
    site_id: MINE,
    section_id: free.id,
    product_id: gift,
  });
  assert.equal(picked.on_sale, false);
  // A free product in a paid section, a paid one in the free section:
  // refused, nothing written.
  await fails(
    pickProductTool,
    { site_id: MINE, section_id: featured.id, product_id: gift },
    'invalid_arguments'
  );
  await fails(
    pickProductTool,
    { site_id: MINE, section_id: free.id, product_id: paid },
    'invalid_arguments'
  );
  // A free product limited to some countries can't be claimed: refused.
  seller.items.get(gift)!.buyerCountries = ['US'];
  await fails(
    pickProductTool,
    { site_id: MINE, section_id: free.id, product_id: gift },
    'invalid_arguments'
  );
  const [saved] = (await store.blocks(home.id)).filter(
    (one) => one.id === free.id
  );
  assert.equal((saved.props.sell as Fields).itemId, gift);
  const [other] = (await store.blocks(home.id)).filter(
    (one) => one.id === featured.id
  );
  assert.equal('sell' in other.props, false);
  assert.deepEqual(
    seller.sent.filter((one) => !['list', 'create'].includes(one.what)),
    [],
    'nothing was put on sale'
  );
});

test('a free product is a free download, and a product’s kind never changes', async () => {
  seller = fakeSeller();
  const store = siteStore(db, { workspaceId: MINE });
  const site = await store.current();
  assert.ok(site);
  const [home] = await store.pages(site.id);
  const free = await store.addBlock(home.id, 'lead-magnet', {});
  assert.ok(free);

  const gift = (
    await call<{ product: { product_id: string; kind: string } }>(saveProduct, {
      site_id: MINE,
      title: 'Free kiln log',
      price: { mode: 'free', currency: 'usd' },
    })
  ).product;
  assert.equal(gift.kind, 'free_download');
  assert.equal(
    (seller.sent.at(-1)?.body as Fields).typeKey,
    'free-download',
    'made as a free download'
  );
  const paid = (
    await call<{ product: { product_id: string; kind: string } }>(saveProduct, {
      site_id: MINE,
      title: 'Kiln pack',
      price: FIXED,
    })
  ).product;
  assert.equal(paid.kind, 'download');
  assert.equal((seller.sent.at(-1)?.body as Fields).typeKey, 'download');

  // Across kinds: refused in words that say what to do, nothing sent.
  const before = seller.sent.length;
  for (const [product_id, price, words] of [
    [gift.product_id, FIXED, /free download.*stays free/],
    [
      gift.product_id,
      { mode: 'pwyw', currency: 'usd', minimum: 500 },
      /stays free/,
    ],
    [
      paid.product_id,
      { mode: 'free', currency: 'usd' },
      /paid download.*can’t be made free/,
    ],
  ] as const)
    await assert.rejects(
      async () =>
        saveProduct.execute(
          { site_id: MINE, product_id, price } as never,
          ctx()
        ),
      (error: unknown) =>
        error instanceof McpToolError &&
        error.code === 'invalid_arguments' &&
        words.test(error.message) &&
        /save_product/.test(error.message)
    );
  assert.equal(seller.sent.length, before, 'Buildbase was asked nothing');

  // Within its kind, a free download changes like any draft.
  const renamed = await call<{ product: { title: string; price: Fields } }>(
    saveProduct,
    {
      site_id: MINE,
      product_id: gift.product_id,
      title: 'Free kiln diary',
      price: { mode: 'free', currency: 'usd' },
    }
  );
  assert.equal(renamed.product.title, 'Free kiln diary');
  assert.equal(renamed.product.price.mode, 'free');

  // Listed, read and given files like a download.
  const { products } = await call<{ products: Fields[] }>(listProducts, {
    site_id: MINE,
  });
  assert.deepEqual(
    products.map((one) => [one.product_id, one.kind]).sort(),
    [
      [gift.product_id, 'free_download'],
      [paid.product_id, 'download'],
    ].sort()
  );
  assert.deepEqual(
    seller.sent
      .filter((one) => one.what === 'list')
      .map((one) => (one.body as Fields).typeKey)
      .sort(),
    ['download', 'free-download']
  );
  const read = await call<{ product: { kind: string; releases: unknown[] } }>(
    getProduct,
    { site_id: MINE, product_id: gift.product_id }
  );
  assert.equal(read.product.kind, 'free_download');
  const release = await call<{ release: { status: string } }>(prepareRelease, {
    site_id: MINE,
    product_id: gift.product_id,
    version: '1.0',
    file_ids: ['f'.repeat(24)],
  });
  assert.equal(release.release.status, 'draft');
  assert.equal(
    (seller.items.get(gift.product_id)!.benefits as Fields[])[0].kind,
    'file'
  );

  // And shown in a Free download section.
  const picked = await call<Fields>(pickProductTool, {
    site_id: MINE,
    section_id: free.id,
    product_id: gift.product_id,
  });
  assert.equal(picked.on_sale, false);
});

test('a file’s kind comes from its name and the type its server gave', () => {
  assert.equal(fileTypeOf('guide.pdf', ''), 'application/pdf');
  assert.equal(
    fileTypeOf('guide.PDF', 'application/octet-stream'),
    'application/pdf'
  );
  assert.equal(fileTypeOf('song.mp3', 'audio/mpeg'), 'audio/mpeg');
  assert.equal(fileTypeOf('guide.pdf', 'text/html'), null);
  assert.equal(fileTypeOf('setup.exe', ''), null);
  assert.equal(fileTypeOf('noextension', ''), null);
  // Data and documents, which Buildbase takes from SDK 1.21.0.
  assert.equal(fileTypeOf('prices.json', ''), 'application/json');
  assert.equal(
    fileTypeOf('budget.xlsx', 'application/octet-stream'),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  assert.equal(
    fileTypeOf('letter.docx', ''),
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
  assert.equal(fileTypeOf('deck.pptx', 'text/html'), null);
});

test('a refusal says what it is, and only a passing fault says to try again', async () => {
  const refused = async (error: Error) => {
    seller = fakeSeller();
    seller.api.create = async () => {
      throw error;
    };
    try {
      await call(saveProduct, { site_id: MINE, title: 'Guide', price: FIXED });
    } catch (thrown) {
      assert.ok(thrown instanceof McpToolError);
      return thrown;
    }
    return assert.fail('It was taken');
  };
  // Buildbase has no seller for the page until Start selling (the
  // directory test of 1 Jan 2027 got "Try again" here, every time).
  const notSelling = await refused(
    new SellerApiError('a new item', 404, 'SELLER_NOT_FOUND')
  );
  assert.equal(notSelling.code, 'not_available');
  assert.match(notSelling.message, /isn’t set up to sell yet/);
  assert.match(notSelling.message, /Start selling/);

  const unknown = await refused(
    new SellerApiError('a new item', 422, 'SOMETHING_NEW')
  );
  assert.match(unknown.message, /422 SOMETHING_NEW/);
  assert.doesNotMatch(unknown.message, /Try again\.$/);

  const busy = await refused(new SellerApiError('a new item', 429));
  assert.equal(busy.code, 'rate_limited');
  for (const fault of [
    new SellerApiError('a new item', 500),
    new TypeError('fetch failed'),
  ]) {
    const thrown = await refused(fault);
    assert.equal(thrown.code, 'upstream_error');
    assert.match(thrown.message, /Try again\.$/);
  }
});
