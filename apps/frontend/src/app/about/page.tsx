import { Metadata } from 'next';
import { AboutView } from '@/features/company';

export const metadata: Metadata = {
    title: 'About Qore',
    description: 'What Qore does: QR code menu, one shared cart per table, split bill with Stripe and separate data for each venue.',
};

export default function AboutPage() {
    return <AboutView />;
}
