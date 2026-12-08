-- CreateEnum
CREATE TYPE "PrepPlanStatus" AS ENUM ('DRAFT', 'ACTIVE', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "kitchen_prep_plans" (
    "id" SERIAL NOT NULL,
    "restaurant_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "notes" TEXT,
    "status" "PrepPlanStatus" NOT NULL DEFAULT 'DRAFT',
    "start_date" TIMESTAMP(3) NOT NULL,
    "end_date" TIMESTAMP(3) NOT NULL,
    "repeat_daily" BOOLEAN NOT NULL DEFAULT true,
    "total_days" INTEGER NOT NULL DEFAULT 1,
    "created_by_user_id" INTEGER,
    "updated_by_user_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "kitchen_prep_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kitchen_prep_plan_items" (
    "id" SERIAL NOT NULL,
    "plan_id" INTEGER NOT NULL,
    "menu_item_id" INTEGER NOT NULL,
    "planned_quantity" INTEGER NOT NULL DEFAULT 1,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "kitchen_prep_plan_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "kitchen_prep_plans_restaurant_id_status_idx" ON "kitchen_prep_plans"("restaurant_id", "status");

-- CreateIndex
CREATE INDEX "kitchen_prep_plans_restaurant_id_start_date_end_date_idx" ON "kitchen_prep_plans"("restaurant_id", "start_date", "end_date");

-- CreateIndex
CREATE INDEX "kitchen_prep_plan_items_plan_id_idx" ON "kitchen_prep_plan_items"("plan_id");

-- CreateIndex
CREATE INDEX "kitchen_prep_plan_items_menu_item_id_idx" ON "kitchen_prep_plan_items"("menu_item_id");

-- AddForeignKey
ALTER TABLE "kitchen_prep_plans" ADD CONSTRAINT "kitchen_prep_plans_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kitchen_prep_plan_items" ADD CONSTRAINT "kitchen_prep_plan_items_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "kitchen_prep_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kitchen_prep_plan_items" ADD CONSTRAINT "kitchen_prep_plan_items_menu_item_id_fkey" FOREIGN KEY ("menu_item_id") REFERENCES "menu_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;