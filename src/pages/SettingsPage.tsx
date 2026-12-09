import type { ReactNode } from 'react';
import { useAuth } from '@/auth/context';
import { SignOutButton } from '@/auth/RequireOwner';
import { useSettings, useUpdateTimeFormat } from '@/data/settings';
import type { Settings } from '@/data/types';
import { formatDuration } from '@/lib/format';
import { DEMO_FLAG_KEY, useLocalFlag } from '@/hooks/useLocalStorage';
import { PageHeader } from '@/components/ui/PageHeader';
import { Checkbox, Segmented } from '@/components/ui/fields';
import { ErrorState, Spinner } from '@/components/ui/feedback';
import { toast } from '@/components/ui/toastStore';

export function SettingsPage() {
  const settings = useSettings();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-2 sm:px-6 lg:px-10 lg:pt-10">
      <PageHeader title="Settings" />
      {settings.isError ? (
        <ErrorState error={settings.error} onRetry={() => settings.refetch()} />
      ) : settings.isPending ? (
        <Spinner />
      ) : (
        <div className="flex flex-col divide-y divide-line border-y border-line">
          <TimeFormat settings={settings.data} />
          <Limits settings={settings.data} />
          <DemoData />
          <Account />
        </div>
      )}
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-3 py-6 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-8">
      <h2 className="text-[18px] font-bold [font-stretch:82%]">{title}</h2>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

function TimeFormat({ settings }: { settings: Settings }) {
  const update = useUpdateTimeFormat();
  return (
    <Block title="Time format">
      <Segmented
        label="Time format"
        value={update.isPending && update.variables ? update.variables : settings.timeFormat}
        onChange={(value) =>
          update.mutate(value, { onSuccess: () => toast.success(value === '12h' ? 'Times now show as 4:05 PM.' : 'Times now show as 16:05.') })
        }
        options={[
          { value: '24h', label: '24-hour, 16:05' },
          { value: '12h', label: '12-hour, 4:05 PM' },
        ]}
      />
    </Block>
  );
}

function Limits({ settings }: { settings: Settings }) {
  return (
    <Block title="Workout limits">
      <p className="mb-3 text-[15px] text-ink-2">
        The database applies these to every workout, so an open workout can’t run on forever. A workout ends on its own when:
      </p>
      <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[15px]">
        <li>{settings.inactivityMinutes} minutes pass without a set being logged</li>
        <li>a pause lasts longer than {settings.maxPauseMinutes} minutes</li>
        <li>it reaches {formatDuration(settings.maxSessionMinutes * 60)} in total</li>
        <li>the day ends: midnight in {settings.timeZone.replace('_', ' ')} time</li>
      </ul>
      <p className="mt-3 text-[15px] text-ink-2">
        Sets done before then are kept and count toward progress. Dates and times throughout the app use {settings.timeZone.replace('_', ' ')} time.
      </p>
    </Block>
  );
}

function DemoData() {
  const [showDemo, setShowDemo] = useLocalFlag(DEMO_FLAG_KEY);
  return (
    <Block title="Demo data">
      <Checkbox
        label="Show demo data"
        hint="Adds the sample workouts to Today and History, marked Demo data, and lets Progress and Body weight show the sample on request. It is never mixed into your own numbers. This choice is kept on this device only."
        checked={showDemo}
        onChange={(e) => setShowDemo(e.target.checked)}
      />
    </Block>
  );
}

function Account() {
  const { session } = useAuth();
  return (
    <Block title="Account">
      <p className="mb-3 text-[15px]">
        Signed in as <strong className="break-all">{session?.user.email ?? 'the owner'}</strong>.
      </p>
      <SignOutButton />
    </Block>
  );
}
