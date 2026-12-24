import type { ReactNode } from 'react';

import { SegmentMessages } from '@/shared/providers/SegmentMessages';

export default function PrivacyLayout({ children }: { children: ReactNode }) {
    return <SegmentMessages segment="legal">{children}</SegmentMessages>;
}
