import type { ReactNode } from 'react';

import { SegmentMessages } from '@/shared/providers/SegmentMessages';

export default function RegisterLayout({ children }: { children: ReactNode }) {
    return <SegmentMessages segment="auth">{children}</SegmentMessages>;
}
