import type { Metadata, ResolvingMetadata } from 'next';
import { dehydrate, HydrationBoundary, QueryClient } from '@tanstack/react-query';
import { isReservedSlug, type PublicTenantResponse, type ThemeConfig } from '@my-app/types';
import { DemoTopBanner } from '@/features/public-menu/components/DemoTopBanner';
import { SegmentMessages } from '@/shared/providers/SegmentMessages';
import { PublicThemeInjector } from '@/features/public-venue/theme/PublicThemeInjector';

interface LayoutProps {
    children: React.ReactNode;
    params: Promise<{ slug: string }>;
}

/**
 * The page and its metadata share this one request: Next.js reuses equal requests while it renders a page.
 * The browser asks for the profile again, so an owner sees a change right away.
 */
async function fetchPublicTenant(slug: string): Promise<PublicTenantResponse | null> {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
    const res = await fetch(`${apiUrl}/tenants/public/${encodeURIComponent(slug)}`, {
        next: { revalidate: 30 },
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.data ?? null;
}

export async function generateMetadata(
    props: LayoutProps,
    _parent: ResolvingMetadata,
): Promise<Metadata> {
    const { slug } = await props.params;

    if (!slug || isReservedSlug(slug)) {
        return {};
    }

    try {
        const tenant = await fetchPublicTenant(slug);
        if (!tenant) {
            return {
                title: `${slug} | Qore`,
            };
        }

        const venueName = tenant.name || slug;
        const description =
            tenant.settings?.description ||
            `Browse the digital menu, place table orders, and book a table at ${venueName}. Powered by Qore.`;

        const ogImages: string[] = [];
        if (tenant.settings?.coverUrl) {
            ogImages.push(tenant.settings.coverUrl);
        } else if (tenant.settings?.logoUrl) {
            ogImages.push(tenant.settings.logoUrl);
        }

        return {
            title: `${venueName} — Menu, Orders & Reservations`,
            description,
            openGraph: {
                title: `${venueName} — Digital Menu & Table Orders`,
                description,
                type: 'website',
                images: ogImages.length > 0 ? ogImages : undefined,
            },
            twitter: {
                card: 'summary_large_image',
                title: `${venueName} — Digital Menu & Table Orders`,
                description,
                images: ogImages.length > 0 ? ogImages : undefined,
            },
        };
    } catch {
        return {
            title: `${slug} | Qore`,
        };
    }
}

export default async function VenueLayout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ slug: string }>;
}) {
    const { slug } = await params;

    let activeTheme: ThemeConfig | null = null;
    const queryClient = new QueryClient();
    if (slug && !isReservedSlug(slug)) {
        try {
            const tenant = await fetchPublicTenant(slug);
            if (tenant) {
                activeTheme = (tenant.activeTheme?.themeConfig as ThemeConfig) ?? null;
                // Same key as `useGetPublicTenant`: the page has content before its scripts load.
                queryClient.setQueryData(['tenants', 'public', slug], tenant);
            }
        } catch {
            // The browser loads the profile itself.
        }
    }

    return (
        <SegmentMessages segment="venue">
            <HydrationBoundary state={dehydrate(queryClient)}>
                <PublicThemeInjector theme={activeTheme} slug={slug} />
                <DemoTopBanner slug={slug} />
                {children}
            </HydrationBoundary>
        </SegmentMessages>
    );
}
