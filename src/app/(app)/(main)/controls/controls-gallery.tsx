'use client';

import { useRef, useState } from 'react';
import {
  Table,
  TableBody,
  TableBulkBar,
  TableCaption,
  TableCell,
  TableEmpty,
  TableFilters,
  TableFrame,
  TableHead,
  TableHeader,
  TableLoading,
  TablePagination,
  TableRow,
  TableSearch,
} from '@/components/data-table';
import { pageOf, tableWhen, type TableQuery } from '@/lib/table';
import { DatesGallery } from './dates-gallery';
import { FontPicker } from '@/components/font-picker';
import { catalogueChoice } from '@/lib/font-picker';
import {
  Avatar,
  Banner,
  Button,
  ButtonLink,
  Card,
  CardHeader,
  Checkbox,
  ConfirmDialog,
  Dialog,
  DialogActions,
  CountBadge,
  EmptyState,
  FilterChip,
  IconButton,
  ListRow,
  SaveStatus,
  Menu,
  Metric,
  Progress,
  Radio,
  SegmentedControl,
  SelectField,
  Skeleton,
  Spinner,
  StatusChip,
  Switch,
  TabPanel,
  Tabs,
  TextArea,
  TextField,
  useDone,
  useToast,
} from '@/components/app-ui';
import { checksNow } from '@/lib/app-ui';

const Dots = () => (
  <svg aria-hidden viewBox="0 0 16 16" className="size-4 fill-current">
    <circle cx="3.5" cy="8" r="1.25" />
    <circle cx="8" cy="8" r="1.25" />
    <circle cx="12.5" cy="8" r="1.25" />
  </svg>
);

const addressRule = (value: string) =>
  /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value)
    ? null
    : 'Use lowercase letters, numbers and single hyphens.';

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Card aria-labelledby={`g-${title}`}>
      <h2 id={`g-${title}`} className="text-app-heading text-lv-text m-0 mb-3">
        {title}
      </h2>
      <div className="flex flex-wrap items-start gap-3">{children}</div>
    </Card>
  );
}

export function ControlsGallery() {
  const [done, flash] = useDone();
  const [busy, setBusy] = useState(false);
  const [address, setAddress] = useState('My Page');
  const [shown, setShown] = useState(false);
  const [view, setView] = useState<'phone' | 'tablet' | 'computer'>('phone');
  const [tab, setTab] = useState<'content' | 'style' | 'visibility'>('content');
  const [picked, setPicked] = useState('');
  const [filter, setFilter] = useState(true);
  const [on, setOn] = useState(true);
  const check = (event: 'blur' | 'input', value: string) => {
    if (checksNow(event, shown)) setShown(Boolean(addressRule(value)) || shown);
  };
  const error = shown ? addressRule(address) : null;

  return (
    <main className="font-app max-w-app-content mx-auto grid gap-4 p-4 md:p-6">
      <h1 className="text-app-title font-app-display text-lv-text m-0">
        Controls
      </h1>
      <Banner
        tone="warn"
        title="Changes not live yet"
        action={<Button size="sm">Review changes</Button>}
      >
        Visitors see the last version you published.
      </Banner>

      <Section title="Buttons">
        <Button look="primary">Publish changes</Button>
        <Button>Copy link</Button>
        <Button look="ghost">Cancel</Button>
        <Button look="danger">Delete page</Button>
        <Button look="danger-fill">Delete for good</Button>
        <Button size="sm">Small</Button>
        <Button size="lg" look="primary">
          Make a page
        </Button>
        <Button disabled>Not now</Button>
        <Button
          look="primary"
          loading={busy}
          onClick={() => {
            setBusy(true);
            setTimeout(() => setBusy(false), 1500);
          }}
        >
          Save
        </Button>
        <Button done={done} onClick={() => flash('Copied')}>
          Copy address
        </Button>
        <ButtonLink href="/help">Open help</ButtonLink>
        <IconButton label="More about this" icon={<Dots />} />
      </Section>

      <Section title="Fields">
        <div className="grid w-full gap-4 md:grid-cols-2">
          <TextField
            label="Address"
            prefix="levuche.com/"
            value={address}
            onChange={(event) => {
              setAddress(event.target.value);
              check('input', event.target.value);
            }}
            onBlur={(event) => check('blur', event.target.value)}
            error={error}
            valid={shown && !error ? 'That address is free' : undefined}
            hint="Your page’s own link."
          />
          <TextField
            label="Page name"
            defaultValue="Corner Bakery"
            count={{ used: 13, max: 60 }}
          />
          <TextField label="Tagline" optional placeholder="Fresh bread daily" />
          <TextField label="Checking" checking defaultValue="corner-bakery" />
          <TextField label="Read only" readOnly defaultValue="pg_made_up" />
          <TextField
            label="Turned off"
            disabled
            defaultValue="Only owners can change this"
            hint="Only owners can change this."
          />
          <TextArea label="About" optional rows={3} />
          <SelectField label="Time zone" defaultValue="utc">
            <option value="utc">UTC</option>
            <option value="lisbon">Lisbon</option>
          </SelectField>
        </div>
      </Section>

      <Section title="Choices">
        <div className="grid gap-2">
          <Checkbox label="Show the badge" defaultChecked />
          <Checkbox label="Pick all" indeterminate />
          <Checkbox
            label="Not for viewers"
            disabled
            hint="Ask the owner to change this."
          />
        </div>
        <fieldset className="m-0 grid gap-2 border-0 p-0">
          <legend className="text-app-label text-lv-text mb-1">
            Who can see it
          </legend>
          {['Everyone', 'People with the link', 'Only you'].map((label) => (
            <Radio
              key={label}
              name="who"
              label={label}
              checked={picked === label}
              onChange={() => setPicked(label)}
            />
          ))}
        </fieldset>
        <div className="grid gap-2">
          <Switch
            label="Answers by email"
            checked={on}
            onChange={() => setOn(!on)}
          />
          <Switch label="Off and locked" disabled />
        </div>
      </Section>

      <Section title="Views and tabs">
        <SegmentedControl
          label="Preview size"
          value={view}
          onChange={setView}
          options={[
            { value: 'phone', label: 'Phone' },
            { value: 'tablet', label: 'Tablet' },
            { value: 'computer', label: 'Computer' },
          ]}
        />
        <div className="w-full">
          <Tabs
            label="Section settings"
            idBase="gallery"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'content', label: 'Content' },
              { value: 'style', label: 'Style' },
              { value: 'visibility', label: 'Visibility' },
            ]}
          />
          {(['content', 'style', 'visibility'] as const).map((value) => (
            <TabPanel
              key={value}
              idBase="gallery"
              value={value}
              hidden={tab !== value}
            >
              <p className="text-app-body text-lv-text-2 m-0 py-3">
                The {value} settings.
              </p>
            </TabPanel>
          ))}
        </div>
      </Section>

      <Section title="Cards and numbers">
        <Card tight className="min-w-56">
          <CardHeader
            title="Visits"
            level={3}
            action={
              <Button look="ghost" size="sm">
                See all
              </Button>
            }
          />
          <Metric
            label="This week"
            value="1,284"
            change={{ words: 'Up 12% on last week', direction: 'up' }}
          />
        </Card>
        <Card tight className="min-w-56">
          <Metric
            label="Answers"
            value="3"
            change={{ words: 'Down 2 on last week', direction: 'down' }}
          />
        </Card>
      </Section>

      <Section title="Rows">
        <div className="grid w-full gap-1">
          <ListRow
            leading={<Avatar name="Ana Ortiz" />}
            title="Ana Ortiz asked about opening times"
            detail="Do you open on Sundays before ten?"
            time="2 min ago"
            unread
          />
          <ListRow
            leading={<Avatar name="Corner Bakery" square />}
            title="Corner Bakery"
            detail="Live"
            selected
          />
          <ListRow title="Plain row" />
        </div>
      </Section>

      <Section title="Status">
        <StatusChip tone="live">Live</StatusChip>
        <StatusChip tone="draft">Draft</StatusChip>
        <StatusChip tone="fix">Fix needed</StatusChip>
        <StatusChip tone="info">In review</StatusChip>
        <StatusChip>Paused</StatusChip>
        <CountBadge count={3} words="unread" />
        <CountBadge count={140} words="unread" />
        <FilterChip
          pressed={filter}
          count={12}
          onClick={() => setFilter(!filter)}
        >
          Unread
        </FilterChip>
      </Section>

      <Section title="Banners">
        <div className="grid w-full gap-2">
          <Banner title="Early access">
            AI agents can help you build your page.
          </Banner>
          <Banner tone="ok" title="Your page is live">
            People can visit it now.
          </Banner>
          <Banner
            tone="err"
            title="Selling is paused"
            action={<Button size="sm">See why</Button>}
          >
            Buyers can’t check out until it’s fixed.
          </Banner>
        </div>
      </Section>

      <Section title="Empty and loading">
        <div className="grid w-full gap-4 md:grid-cols-2">
          <Card>
            <EmptyState
              kind="first-use"
              headingLevel={3}
              title="Answers will show here"
              actions={
                <Button look="primary" size="lg">
                  Add a form
                </Button>
              }
            >
              When someone fills in a form on your page, you’ll read it here.
            </EmptyState>
          </Card>
          <Card>
            <EmptyState
              kind="no-results"
              headingLevel={3}
              title="Nothing matches “sunday”"
              actions={<Button>Clear filters</Button>}
            />
          </Card>
          <Card>
            <EmptyState
              kind="error"
              headingLevel={3}
              title="Stats didn’t load"
              reference="E-1234"
              actions={<Button>Try again</Button>}
            >
              Your page and its visits are safe.
            </EmptyState>
          </Card>
          <Card>
            <EmptyState
              kind="no-access"
              headingLevel={3}
              title="Only the owner and admins see sales"
            />
          </Card>
          <Card>
            <div className="grid gap-2" data-skeleton-demo>
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-8 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          </Card>
          <Card>
            <div className="grid gap-3">
              <Spinner label="Loading answers" />
              <Progress
                value={0.62}
                label="Uploading pictures"
                words="2 of 3, 62%"
              />
              <Progress value={null} label="Importing links" />
            </div>
          </Card>
        </div>
      </Section>

      <Section title="Menu">
        <Menu
          label="Page actions"
          iconOnly
          trigger={<Dots />}
          items={[
            { label: 'Copy link', onSelect: () => flash('Copied') },
            { label: 'Duplicate', onSelect: () => {} },
            {
              label: 'Download',
              onSelect: () => {},
              disabledReason: 'Publish first to download.',
            },
            { label: 'Delete page', onSelect: () => {}, destructive: true },
          ]}
        />
      </Section>
      <Section title="Tables">
        <GalleryTable />
      </Section>
      <Section title="Save status">
        <div className="grid justify-items-end gap-2">
          <SaveStatus state="saved" />
          <SaveStatus state="saving" />
          <SaveStatus state="error" />
        </div>
      </Section>
      <Section title="Offline">
        <Banner tone="warn" title="You’re offline">
          Changes won’t save until you’re back online.
        </Banner>
      </Section>
      <Section title="Dialogs and toasts">
        <DialogsAndToasts />
      </Section>
      <Section title="Fonts">
        <FontsGallery />
      </Section>
      <DatesGallery />
    </main>
  );
}

/** The font picker (ui#464), with its Pairs tab, on made-up choices. */
function FontsGallery() {
  const [heading, setHeading] = useState<string | null>('g:playfair-display');
  const [text, setText] = useState<string | null>('g:montserrat');
  return (
    <div className="grid w-full max-w-sm gap-3" data-gallery-fonts>
      <div className="grid gap-1">
        <span className="font-semibold">Headings</span>
        <FontPicker
          label="Headings"
          value={heading}
          own={['Brand Sans']}
          emptyLabel="Same as words"
          sample="Mira bakes bread"
          onChange={setHeading}
          onPair={(pair) => {
            setHeading(catalogueChoice(pair.heading));
            setText(catalogueChoice(pair.text));
          }}
        />
      </div>
      <div className="grid gap-1">
        <span className="font-semibold">Words</span>
        <FontPicker
          label="Words"
          value={text}
          sample="Mira bakes bread"
          onChange={setText}
        />
      </div>
      <p className="m-0" data-gallery-fonts-picked>
        {heading ?? 'none'} and {text ?? 'none'}
      </p>
    </div>
  );
}

function DialogsAndToasts() {
  const confirm = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLDialogElement>(null);
  const side = useRef<HTMLDialogElement>(null);
  const toast = useToast();
  return (
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => confirm.current?.showModal()}>
        Delete a page
      </Button>
      <Button onClick={() => form.current?.showModal()}>Rename a page</Button>
      <Button onClick={() => side.current?.showModal()}>Open a sheet</Button>
      <Button onClick={() => toast.show('Page saved')}>Show a success</Button>
      <Button
        onClick={() =>
          toast.show('Moved to the bin', {
            action: { label: 'Undo', run: () => toast.show('Put back') },
          })
        }
      >
        Show an undo
      </Button>
      <Button
        onClick={() =>
          toast.show('Couldn’t save your changes', {
            tone: 'err',
            detail: 'Check your connection, then try again.',
            action: { label: 'Retry', run: () => toast.show('Page saved') },
          })
        }
      >
        Show an error
      </Button>
      <Button
        onClick={() => {
          const busy = toast.show('Publishing…', { tone: 'busy' });
          window.setTimeout(() => {
            toast.dismiss(busy);
            toast.show('Published');
          }, 1500);
        }}
      >
        Show progress
      </Button>

      <ConfirmDialog
        ref={confirm}
        id="gallery-delete"
        title="Delete Spring menu?"
        confirm="Delete page"
        danger
        onConfirm={() => {
          confirm.current?.close();
          toast.show('Spring menu deleted');
        }}
      >
        <p className="m-0">
          Visitors can’t open it any more. Its pictures stay in your library.
        </p>
      </ConfirmDialog>

      <Dialog ref={form} id="gallery-rename" title="Rename page">
        <form
          method="dialog"
          className="flex flex-col gap-3"
          onSubmit={() => toast.show('Page renamed')}
        >
          <TextField label="Page name" name="name" defaultValue="Spring menu" />
          <DialogActions>
            <Button onClick={() => form.current?.close()}>Cancel</Button>
            <Button type="submit" look="primary">
              Rename
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <Dialog
        ref={side}
        id="gallery-sheet"
        side
        title="Add a part"
        under={<p className="text-lv-text-2 m-0">Pick one to add it.</p>}
      >
        {['Pictures', 'Prices', 'Opening hours', 'Map', 'Questions'].map(
          (name) => (
            <ListRow key={name} title={name} />
          )
        )}
      </Dialog>
    </div>
  );
}

const DEMO_ROWS = [
  { name: 'Mango Studio', niche: 'Food', state: 'New', views: 1204, ago: 0 },
  { name: 'Kiran Bakes', niche: 'Food', state: 'Contacted', views: 86, ago: 1 },
  {
    name: 'Lotus Yoga',
    niche: 'Fitness',
    state: 'Replied',
    views: 9210,
    ago: 3,
  },
  { name: 'Pixel Pete', niche: 'Design', state: 'Closed', views: 12, ago: 9 },
];

/** The shared table (app#843): frame, chips, numbers, dates, bulk bar. */
function GalleryTable() {
  const [picked, setPicked] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [empty, setEmpty] = useState(false);
  const query: TableQuery = { q: '', state: '', page: 1 };
  const rows = empty ? [] : DEMO_ROWS;
  const shown = pageOf(rows, 1);
  const now = new Date('2026-12-11T15:00:00Z');
  return (
    <div className="grid w-full gap-3" data-gallery-table>
      <div className="flex flex-wrap gap-2">
        <Button look="secondary" onClick={() => setLoading((on) => !on)}>
          {loading ? 'Show rows' : 'Show loading'}
        </Button>
        <Button look="secondary" onClick={() => setEmpty((on) => !on)}>
          {empty ? 'Show rows' : 'Show empty'}
        </Button>
      </div>
      <TableFrame
        toolbar={
          <>
            <TableSearch
              query={query}
              label="Search leads"
              placeholder="Search leads"
            />
            <TableFilters
              base="/controls"
              query={query}
              label="Show"
              filters={[
                { key: '', label: 'All', count: rows.length },
                { key: 'new', label: 'New', count: 1 },
              ]}
            />
          </>
        }
        footer={
          <TablePagination
            base="/controls"
            query={query}
            shown={shown}
            noun="leads"
          />
        }
      >
        <Table label="Leads" stack>
          <TableCaption>Leads</TableCaption>
          <TableHeader>
            <tr>
              <TableHead className="w-10">
                <span className="sr-only">Pick</span>
              </TableHead>
              <TableHead>Lead</TableHead>
              <TableHead>Niche</TableHead>
              <TableHead>Status</TableHead>
              <TableHead numeric>Views</TableHead>
              <TableHead>Updated</TableHead>
            </tr>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableLoading columns={6} rows={3} />
            ) : rows.length === 0 ? (
              <TableEmpty colSpan={6} title="No leads yet">
                A lead is one creator the team is looking at.
              </TableEmpty>
            ) : (
              rows.map((row) => (
                <TableRow key={row.name} data-gallery-row>
                  <TableCell>
                    <input
                      type="checkbox"
                      data-row-check
                      aria-label={`Pick ${row.name}`}
                      checked={picked.includes(row.name)}
                      onChange={(event) =>
                        setPicked((now) =>
                          event.target.checked
                            ? [...now, row.name]
                            : now.filter((one) => one !== row.name)
                        )
                      }
                      className="accent-lv-primary size-4"
                    />
                  </TableCell>
                  <TableCell label="Lead" className="font-medium">
                    {row.name}
                  </TableCell>
                  <TableCell label="Niche">{row.niche}</TableCell>
                  <TableCell label="Status">
                    <StatusChip>{row.state}</StatusChip>
                  </TableCell>
                  <TableCell label="Views" numeric>
                    {row.views.toLocaleString('en-GB')}
                  </TableCell>
                  <TableCell label="Updated" className="whitespace-nowrap">
                    {tableWhen(
                      new Date(
                        now.getTime() - row.ago * 86_400_000 - 3_600_000
                      ),
                      now,
                      'UTC'
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableFrame>
      <TableBulkBar count={picked.length}>
        <Button look="secondary" size="sm">
          Change status
        </Button>
        <Button look="ghost" size="sm" onClick={() => setPicked([])}>
          Clear
        </Button>
      </TableBulkBar>
    </div>
  );
}
