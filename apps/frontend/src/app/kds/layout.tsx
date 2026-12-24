import type { ReactNode } from 'react';

import { SegmentMessages } from '@/shared/providers/SegmentMessages';

export default function KdsLayout({ children }: { children: ReactNode }) {
    return <SegmentMessages segment="kds">{children}</SegmentMessages>;
}
