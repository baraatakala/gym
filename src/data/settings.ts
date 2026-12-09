import { useMemo } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { must } from '@/lib/errors';
import { createFormatters, type Formatters } from '@/lib/format';
import { keys, queryClient } from './queryClient';
import type { Settings } from './types';

export const DEFAULT_TIME_ZONE = 'Asia/Dubai';

async function fetchSettings(): Promise<Settings> {
  const row = must(
    await supabase
      .from('tracker_settings')
      .select('timezone, time_format, max_session_minutes, inactivity_timeout_minutes, max_pause_minutes')
      .eq('id', true)
      .single(),
  );
  return {
    timeZone: row.timezone,
    timeFormat: row.time_format === '12h' ? '12h' : '24h',
    maxSessionMinutes: row.max_session_minutes,
    inactivityMinutes: row.inactivity_timeout_minutes,
    maxPauseMinutes: row.max_pause_minutes,
  };
}

export function useSettings() {
  return useQuery({ queryKey: keys.settings, queryFn: fetchSettings, staleTime: 5 * 60_000 });
}

/** Formatters for the tracker's time zone and the owner's 12/24-hour choice. */
export function useFormatters(): Formatters {
  const { data } = useSettings();
  const timeZone = data?.timeZone ?? DEFAULT_TIME_ZONE;
  const hour12 = data?.timeFormat === '12h';
  return useMemo(() => createFormatters({ timeZone, hour12 }), [timeZone, hour12]);
}

export function useUpdateTimeFormat() {
  return useMutation({
    mutationFn: async (timeFormat: Settings['timeFormat']) => {
      must(await supabase.from('tracker_settings').update({ time_format: timeFormat }).eq('id', true));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.settings }),
  });
}
