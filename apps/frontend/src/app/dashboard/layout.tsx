import type { ReactNode } from 'react';

import { SegmentMessages } from '@/shared/providers/SegmentMessages';

export default function DashboardLayout({ children }: { children: ReactNode }) {
    return <SegmentMessages segment="dashboard">{children}</SegmentMessages>;
}
