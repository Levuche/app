'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import {
  Button,
  Calendar,
  Card,
  DateField,
  DateRangeField,
  DateTimeField,
  TimeField,
} from '@/components/app-ui';
import { addDays, weekdayOf, type Day, type DayRange } from '@/lib/app-dates';

/*
 * The date controls (app#993) in every state, for the end-to-end tests and
 * the pictures. Today is pinned to Monday 14 Dec 2026 so tests and
 * screenshots draw the same days every time. Made-up words only.
 */
export const GALLERY_TODAY: Day = '2026-12-14';

const weekend = (day: Day) =>
  weekdayOf(day) === 0 || weekdayOf(day) === 6 ? 'Closed at weekends' : false;

const BOOKINGS: Record<Day, { count: number; label: string }> = {
  '2026-12-15': { count: 1, label: '1 booking' },
  '2026-12-17': { count: 3, label: '3 bookings' },
  '2026-12-22': { count: 2, label: '2 bookings' },
};

function Part({ title, children }: { title: string; children: ReactNode }) {
  const id = `dates-${title.toLowerCase().replace(/\W+/g, '-')}`;
  return (
    <Card aria-labelledby={id}>
      <h2 id={id} className="text-app-heading text-lv-text m-0 mb-3">
        {title}
      </h2>
      {children}
    </Card>
  );
}

export function DatesGallery() {
  const [day, setDay] = useState<Day | ''>('2026-12-17');
  const [range, setRange] = useState<DayRange>({
    from: '2026-12-08',
    to: '2026-12-14',
  });
  const [loading, setLoading] = useState(false);
  const [booked, setBooked] = useState(true);
  const [posted, setPosted] = useState<string | null>(null);

  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPosted(
      [...data.entries()].map(([key, v]) => `${key}=${String(v)}`).join(' & ')
    );
  };

  return (
    <div className="grid gap-4" data-dates-gallery>
      <Part title="Calendar">
        <div className="flex flex-wrap items-start gap-6">
          <div className="grid gap-2">
            <Calendar
              label="Bookings"
              today={GALLERY_TODAY}
              value={day}
              onSelect={setDay}
              marks={booked ? BOOKINGS : undefined}
              loading={loading}
              isDisabled={weekend}
              min={GALLERY_TODAY}
            />
            <p className="text-app-small text-lv-text-2 m-0" role="status">
              {day ? `Picked ${day}` : 'Nothing picked'}
            </p>
            <Button
              size="sm"
              onClick={() => {
                setLoading(true);
                setBooked(false);
                setTimeout(() => {
                  setLoading(false);
                  setBooked(true);
                }, 1500);
              }}
            >
              Load bookings again
            </Button>
          </div>
          <Calendar
            label="Small calendar"
            size="sm"
            today={GALLERY_TODAY}
            defaultMonth="2027-02"
            weekStartsOn={0}
          />
        </div>
      </Part>

      <Part title="Range calendar">
        <div className="grid gap-2 overflow-x-auto">
          <Calendar
            mode="range"
            label="Report days"
            months={2}
            today={GALLERY_TODAY}
            defaultMonth="2026-11"
            max={GALLERY_TODAY}
            range={range}
            onRangeChange={setRange}
          />
          <p className="text-app-small text-lv-text-2 m-0" role="status">
            {range.from ?? '…'} to {range.to ?? '…'}
          </p>
        </div>
      </Part>

      <Part title="Date fields">
        <div className="grid w-full gap-4 md:grid-cols-2">
          <DateField label="Publish on" today={GALLERY_TODAY} />
          <DateField
            label="Look again on"
            optional
            today={GALLERY_TODAY}
            defaultValue="2026-12-21"
            hint="We’ll put it back on your list that day."
          />
          <DateField
            label="Discount ends"
            today={GALLERY_TODAY}
            min={GALLERY_TODAY}
            max={addDays(GALLERY_TODAY, 90)}
            hint="Any day in the next 90 days."
          />
          <DateField
            label="Visit day"
            today={GALLERY_TODAY}
            isDisabled={weekend}
            defaultValue="2026-12-19"
            error="Closed at weekends. Pick a weekday."
          />
          <DateField
            label="Read only"
            readOnly
            today={GALLERY_TODAY}
            defaultValue="2026-12-01"
          />
          <DateField
            label="Turned off"
            disabled
            today={GALLERY_TODAY}
            defaultValue="2026-12-01"
            hint="Only owners can change this."
          />
          <DateField
            label="The first day this section shows on your page for visitors from every country"
            today={GALLERY_TODAY}
            hint="A long label and a long hint wrap under each other and never push the field past the screen, even at 320 px wide or with text made twice as big."
          />
        </div>
      </Part>

      <Part title="Date ranges">
        <div className="grid w-full gap-4 md:grid-cols-2">
          <DateRangeField label="Answers sent" today={GALLERY_TODAY} />
          <DateRangeField
            label="Visits"
            today={GALLERY_TODAY}
            defaultValue={{ from: '2026-12-08', to: '2026-12-14' }}
            max={GALLERY_TODAY}
            hint="Up to today."
          />
          <DateRangeField
            label="Sales"
            today={GALLERY_TODAY}
            presets={[]}
            error="Pick a range of 90 days or less."
            defaultValue={{ from: '2026-06-01', to: '2026-12-14' }}
          />
          <DateRangeField label="Turned off" disabled today={GALLERY_TODAY} />
        </div>
      </Part>

      <Part title="Times">
        <div className="grid w-full gap-4 md:grid-cols-2">
          <TimeField label="Starts at" />
          <TimeField
            label="Ends at"
            hour12
            step={15}
            defaultValue="17:30"
            hint="Every 15 minutes, 12 hour."
          />
          <TimeField
            label="Opening time"
            min="08:00"
            max="20:00"
            error="Pick a time from 8 am to 8 pm."
            defaultValue="07:00"
          />
          <TimeField label="Turned off" disabled defaultValue="09:00" />
        </div>
      </Part>

      <Part title="Day and time">
        <div className="grid w-full gap-4 md:grid-cols-2">
          <DateTimeField
            label="Publish at"
            today={GALLERY_TODAY}
            min={GALLERY_TODAY}
            zone="Europe/London (GMT)"
          />
          <DateTimeField
            label="Show until"
            today={GALLERY_TODAY}
            defaultValue="2026-12-24T18:00"
            hint="The section hides after this."
            zone="Europe/London (GMT)"
          />
          <DateTimeField
            label="Turned off"
            disabled
            today={GALLERY_TODAY}
            defaultValue="2026-12-24T18:00"
            zone={false}
          />
        </div>
      </Part>

      <Part title="In a form">
        <form onSubmit={send} className="grid gap-4" data-dates-form>
          <div className="grid w-full gap-4 md:grid-cols-2">
            <DateField
              label="Day to post"
              name="day"
              today={GALLERY_TODAY}
              defaultValue="2026-12-17"
            />
            <TimeField label="Time to post" name="time" defaultValue="09:30" />
            <DateRangeField
              label="Range to post"
              fromName="from"
              toName="to"
              today={GALLERY_TODAY}
              defaultValue={{ from: '2026-12-01', to: '2026-12-14' }}
            />
            <DateTimeField
              label="Moment to post"
              name="at"
              today={GALLERY_TODAY}
              defaultValue="2026-12-24T18:00"
              zone={false}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button look="primary" type="submit">
              Send the form
            </Button>
            <p
              className="text-app-small text-lv-text-2 m-0 min-w-0 break-words"
              role="status"
              data-posted
            >
              {posted ?? 'Not sent yet'}
            </p>
          </div>
        </form>
      </Part>
    </div>
  );
}
