import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';

import { InventoryIntegrationService } from './inventory-integration.service';
import { InventoryService } from './inventory.service';

/**
 * Runs the daily kitchen shortfall check for each restaurant at its configured
 * time (e.g. 08:00). Polls every minute so each restaurant can have its own time.
 */
@Injectable()
export class PrepPlanRequisitionScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(PrepPlanRequisitionScheduler.name);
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
      const settings = await this.inventoryService.listEnabledPrepPlanInventorySettings();
      if (settings.length === 0) return;

      const now = new Date();
      const currentHHmm = `${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes(),
      ).padStart(2, '0')}`;
      const todayKey = this.dateKey(now);

      for (const setting of settings) {
        if (setting.checkTime !== currentHHmm) continue;

        const lastKey = setting.lastRunDate ? this.dateKey(setting.lastRunDate) : null;
        if (lastKey === todayKey) continue;

        try {
          const result = await this.inventoryService.runPrepPlanRequisitionCheck(
            setting.restaurantId,
            this.integrationService,
            { manual: false },
          );
          this.logger.log(
            `Daily auto-requisition check for restaurant ${setting.restaurantId} -> ${result?.message}`,
          );
        } catch (error: any) {
          this.logger.warn(
            `Auto-requisition check failed for restaurant ${setting.restaurantId}: ${
              error?.message || error
            }`,
          );
        }
      }
    } catch (error: any) {
      this.logger.error(`Auto-requisition scheduler tick failed: ${error?.message || error}`);
    } finally {
      this.running = false;
    }
  }

  private dateKey(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
      date.getDate(),
    ).padStart(2, '0')}`;
  }
}
