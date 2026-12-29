import { applyPlan, FILTERS, PlanLabel, type MeDto } from '@mila/shared';

/** How many paid filters are on right now. */
export function filterCount(me: MeDto): number {
  if (!me.preferences) return 0;
  const f = applyPlan(me.preferences, me.plan.current);
  return FILTERS.filter(({ key }) => key && (Array.isArray(f[key]) ? f[key].length : f[key])).length;
}

const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
export function planEnds(p: MeDto['plan']): string {
  if (!p.endsAt) return '';
  if (p.superEndsAt && p.superEndsAt !== p.endsAt) return `Super Premium until ${day(p.superEndsAt)}, then Premium until ${day(p.endsAt)}.`;
  return `${PlanLabel[p.current]} until ${day(p.endsAt)}.`;
}
