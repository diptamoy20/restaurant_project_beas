-- CreateTable
CREATE TABLE "prep_plan_inventory_settings" (
    "id" SERIAL NOT NULL,
    "restaurant_id" INTEGER NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "check_time" TEXT NOT NULL DEFAULT '08:00',
    "last_run_date" TIMESTAMP(3),
    "last_run_summary" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prep_plan_inventory_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "prep_plan_inventory_settings_restaurant_id_key" ON "prep_plan_inventory_settings"("restaurant_id");

-- AddForeignKey
ALTER TABLE "prep_plan_inventory_settings" ADD CONSTRAINT "prep_plan_inventory_settings_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;