'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useAppLanguage, useSay } from '@/components/app-words';
import {
  APP_LANGUAGES,
  type AppLanguage,
  keepLanguage,
} from '@/lib/app-words/say';
import { cn } from '@levuche/kit';

/**
 * Changes the language of the app's own buttons and labels, on this device.
 * Shown to people who came in another language (`&lang=hi`), and to them
 * still once they pick English, so they can go back. What is picked shows at
 * once, and the switch is busy until the screen has been drawn in it.
 */
export function LanguageSwitch({ className }: { className?: string }) {
  const language = useAppLanguage();
  const say = useSay();
  const router = useRouter();
  const [picked, setPicked] = useState<AppLanguage | null>(null);
  const [waiting, startWaiting] = useTransition();
  if (!language) return null;
  return (
    <select
      data-language-switch
      aria-label={say('Language of the buttons')}
      aria-busy={waiting || undefined}
      value={waiting && picked ? picked : language}
      onChange={(event) => {
        const next = event.target.value as AppLanguage;
        setPicked(next);
        keepLanguage(next);
        startWaiting(() => router.refresh());
      }}
      className={cn(
        'border-lv-line-strong bg-lv-surface text-lv-text text-app-label rounded-app-md hover:border-lv-link min-h-app-control cursor-pointer border px-2 transition-[border-color,opacity] pointer-coarse:min-h-11',
        waiting && 'cursor-progress opacity-60',
        className
      )}
    >
      {Object.entries(APP_LANGUAGES).map(([key, own]) => (
        <option key={key} value={key} lang={key}>
          {own}
        </option>
      ))}
    </select>
  );
}
