import { LandingView } from '@/features/landing';
import { SegmentMessages } from '@/shared/providers/SegmentMessages';

export default function HomePage() {
    return (
        <SegmentMessages segment="landing">
            <LandingView />
        </SegmentMessages>
    );
}
