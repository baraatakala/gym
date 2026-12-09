import { dateInZone, type ISODate } from '@/lib/dates';
import { useFormatters } from '@/data/settings';
import { useMinuteNow } from './useNow';

/** Today's date in the tracker's time zone; changes at local midnight. */
export function useToday(): ISODate {
  const now = useMinuteNow();
  const { timeZone } = useFormatters();
  return dateInZone(now, timeZone);
}
