import type { ReactNode } from 'react';

import { SegmentMessages } from '@/shared/providers/SegmentMessages';

export default function ContactLayout({ children }: { children: ReactNode }) {
    return <SegmentMessages segment="company">{children}</SegmentMessages>;
}
