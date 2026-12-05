import type { RecipientStatus } from '@/types';

export const FOLLOW_UP_SEGMENTS = {
  delivered: {
    label: 'Delivered, no read recorded',
    description: 'Delivery confirmed with no read or reply recorded.',
  },
  read: {
    label: 'Read, no reply recorded',
    description: 'Read confirmed with no reply recorded.',
  },
  replied: {
    label: 'Replied',
    description: 'Reply recorded on this campaign.',
  },
} satisfies Partial<Record<RecipientStatus, { label: string; description: string }>>;

export type FollowUpSegment = keyof typeof FOLLOW_UP_SEGMENTS;

export function isFollowUpSegment(value: string | null): value is FollowUpSegment {
  return value !== null && Object.hasOwn(FOLLOW_UP_SEGMENTS, value);
}
