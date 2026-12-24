import { Metadata } from 'next';
import { ContactView } from '@/features/company';

export const metadata: Metadata = {
    title: 'Contact',
    description: 'Email addresses for questions about Qore and short answers about setup, payments and plans.',
};

export default function ContactPage() {
    return <ContactView />;
}
