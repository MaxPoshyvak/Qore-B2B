-- Indexes for the columns that orders, menus, carts, reservations and analytics filter by.
-- IF NOT EXISTS: safe on a database where some of them were already added by hand.

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CartItem_cartSessionId_idx" ON "CartItem"("cartSessionId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CartItem_menuItemId_idx" ON "CartItem"("menuItemId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CartSession_tableId_isActive_idx" ON "CartSession"("tableId", "isActive");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Feedback_tenantId_createdAt_idx" ON "Feedback"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Feedback_orderId_idx" ON "Feedback"("orderId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HappyHourRule_tenantId_idx" ON "HappyHourRule"("tenantId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "MenuCategory_tenantId_sortOrder_idx" ON "MenuCategory"("tenantId", "sortOrder");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "MenuItem_tenantId_idx" ON "MenuItem"("tenantId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "MenuItem_categoryId_sortOrder_idx" ON "MenuItem"("categoryId", "sortOrder");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "MenuView_tenantId_viewedAt_idx" ON "MenuView"("tenantId", "viewedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Order_tenantId_createdAt_idx" ON "Order"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Order_tenantId_status_idx" ON "Order"("tenantId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Order_tableId_idx" ON "Order"("tableId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "OrderItem_orderId_idx" ON "OrderItem"("orderId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "OrderItem_menuItemId_idx" ON "OrderItem"("menuItemId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "OrderItem_paymentTransactionId_idx" ON "OrderItem"("paymentTransactionId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Reservation_tenantId_reservedAt_idx" ON "Reservation"("tenantId", "reservedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Tenant_ownerId_idx" ON "Tenant"("ownerId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "TenantTheme_tenantId_idx" ON "TenantTheme"("tenantId");

