'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { MenuItemResponse } from '@my-app/types';

/**
 * Страва, яку гість сконфігурував у `GuestItemModal`, але ще не додав у кошик
 * (бо не має сесії або не назвався). Раніше тут лежав лише `menuItemId`, тож
 * після діалогу з іменем губилися і кількість, і вибрані модифікатори.
 */
export type PendingCartItem = {
    menuItemId: string;
    quantity: number;
    /** Обрані `ModifierOption.id` — порядок не важливий. */
    selectedOptionIds: string[];
};

type CartState = {
    /** The venue this cart belongs to. */
    venueSlug: string | null;
    /** Guest display name — the only piece of guest identity kept in this store. */
    guestName: string | null;
    isNameModalOpen: boolean;
    isCartDrawerOpen: boolean;
    /** Current dish being viewed / customized in GuestItemModal. */
    selectedDish: MenuItemResponse | null;
    isDishModalOpen: boolean;
    /** Internal: a dish the guest configured before naming themselves; flushed once named. */
    pendingCartItem: PendingCartItem | null;
    /** Takeaway (single-player) cart session id, when the guest opted for order-ahead. */
    takeawaySessionId: string | null;
    /** Drives the Dine-in vs Takeaway interception modal. */
    isOrderTypeModalOpen: boolean;
    /** Drives the Takeaway checkout (name + pickup time) modal. */
    isTakeawayCheckoutOpen: boolean;
    /** Preferred pickup mode for a takeaway order. */
    pickupMode: 'asap' | 'scheduled';
    /** Chosen pickup time (HH:mm) when `pickupMode` is "scheduled". */
    pickupTime: string | null;
    /** Venue currency code for guest pricing display. */
    currency: string;
    /** Call when a menu opens: an unfinished order of another venue is dropped. */
    enterVenue: (venueSlug: string) => void;
    setGuestName: (name: string) => void;
    setCartDrawerOpen: (isOpen: boolean) => void;
    setNameModalOpen: (isOpen: boolean) => void;
    setSelectedDish: (dish: MenuItemResponse | null) => void;
    setPendingCartItem: (item: PendingCartItem | null) => void;
    setTakeawaySessionId: (sessionId: string | null) => void;
    setOrderTypeModalOpen: (isOpen: boolean) => void;
    setTakeawayCheckoutOpen: (isOpen: boolean) => void;
    setPickupMode: (mode: 'asap' | 'scheduled') => void;
    setPickupTime: (time: string | null) => void;
    setCurrency: (currency: string) => void;
};

/**
 * Local cart contents now live on the server (see `useSharedCart`). This store keeps
 * only UI/onboarding state plus the guest's display name. The guest's session id
 * lives in the shared `useTableSessionStore` and is persisted to `sessionStorage`
 * alongside `guestName` so identity survives a page refresh. The takeaway session
 * id is persisted too so a takeaway order survives a refresh.
 */
export const useCartStore = create<CartState>()(
    persist(
        (set) => ({
            venueSlug: null,
            guestName: null,
            isNameModalOpen: false,
            isCartDrawerOpen: false,
            selectedDish: null,
            isDishModalOpen: false,
            pendingCartItem: null,
            takeawaySessionId: null,
            isOrderTypeModalOpen: false,
            isTakeawayCheckoutOpen: false,
            pickupMode: 'asap',
            pickupTime: null,
            currency: 'USD',

            enterVenue: (venueSlug) =>
                set((state) =>
                    state.venueSlug === venueSlug
                        ? state
                        : {
                              venueSlug,
                              takeawaySessionId: null,
                              pendingCartItem: null,
                              selectedDish: null,
                              isDishModalOpen: false,
                              pickupMode: 'asap',
                              pickupTime: null,
                          },
                ),
            setGuestName: (name) => set({ guestName: name.trim(), isNameModalOpen: false }),
            setCartDrawerOpen: (isOpen) => set({ isCartDrawerOpen: isOpen }),
            setNameModalOpen: (isOpen) => set({ isNameModalOpen: isOpen }),
            setSelectedDish: (dish) => set({ selectedDish: dish, isDishModalOpen: !!dish }),
            setPendingCartItem: (item) => set({ pendingCartItem: item }),
            setTakeawaySessionId: (sessionId) => set({ takeawaySessionId: sessionId }),
            setOrderTypeModalOpen: (isOpen) => set({ isOrderTypeModalOpen: isOpen }),
            setTakeawayCheckoutOpen: (isOpen) => set({ isTakeawayCheckoutOpen: isOpen }),
            setPickupMode: (mode) => set({ pickupMode: mode }),
            setPickupTime: (time) => set({ pickupTime: time }),
            setCurrency: (currency) => set({ currency }),
        }),
        {
            name: 'qore-cart-session',
            storage: createJSONStorage(() => sessionStorage),
            partialize: (state) => ({
                venueSlug: state.venueSlug,
                guestName: state.guestName,
                takeawaySessionId: state.takeawaySessionId,
                currency: state.currency,
            }),
        },
    ),
);
