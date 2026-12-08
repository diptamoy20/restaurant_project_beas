import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';

import { InventoryIntegrationService } from './inventory-integration.service';
import { InventoryService } from './inventory.service';

/**
 * Periodically mirrors ERP kitchen data (stock + transfers) into the local
 * restaurant_db kitchen tables so the admin panel never shows stale/blank data.
 */
@Injectable()
export class KitchenMirrorScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(KitchenMirrorScheduler.name);
  private running = false;

  constructor(
    private readonly inventoryService: InventoryService,
    private readonly integrationService: InventoryIntegrationService,
  ) {}

  onApplicationBootstrap() {
    setInterval(() => {
      void this.tick();
    }, 60_000);
    void this.tick();
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const restaurants = await this.inventoryService.listAllRestaurantIds();
      for (const restaurantId of restaurants) {
        try {
          const result = await this.inventoryService.mirrorKitchenFromErp(
            restaurantId,
            this.integrationService,
          );
          if (
            result.kitchenStockSynced > 0 ||
            result.transfersSynced > 0 ||
            result.transferItemsSynced > 0
          ) {
            this.logger.log(
              `Kitchen mirror for restaurant ${restaurantId}: ` +
                `${result.kitchenStockSynced} stock, ${result.transfersSynced} transfers, ` +
                `${result.transferItemsSynced} transfer items`,
            );
          } else if (result.skipped.length) {
            this.logger.log(
              `Kitchen mirror for restaurant ${restaurantId}: nothing synced ` +
                `(unmapped: ${result.skipped.join(', ')})`,
            );
          }
        } catch (error: any) {
          this.logger.warn(
            `Kitchen mirror failed for restaurant ${restaurantId}: ${error?.message || error}`,
          );
        }
      }
    } catch (error: any) {
      this.logger.error(`Kitchen mirror scheduler tick failed: ${error?.message || error}`);
    } finally {
      this.running = false;
    }
  }
}
