import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  InventoryTransactionType,
  InventoryType,
  PrepPlanStatus,
  RequisitionStatus,
  StockStatus,
  TransferStatus,
} from '@prisma/client';

import { CreateInventoryIngredientDto } from './dto/create-inventory-ingredient.dto';
import { CreateInventoryItemDto } from './dto/create-inventory-item.dto';
import { CreateKitchenTransferDto, TransferItemDto } from './dto/create-kitchen-transfer.dto';
import { CreatePrepPlanDto, UpdatePrepPlanDto } from './dto/create-prep-plan.dto';
import { CreateRecipeDto } from './dto/create-recipe.dto';
import { CreateRequisitionDto } from './dto/create-requisition.dto';
import { UpdatePrepPlanInventorySettingDto } from './dto/update-prep-plan-inventory-setting.dto';
import { InventoryIntegrationService } from './inventory-integration.service';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class InventoryService {
  private readonly logger = new Logger(InventoryService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Helper to resolve restaurant ID (default to first active restaurant if not specified)
   */
  private async getEffectiveRestaurantId(restaurantId?: number): Promise<number> {
    if (restaurantId) return restaurantId;
    const first = await this.prisma.restaurant.findFirst({ select: { id: true } });
    if (!first) throw new NotFoundException('No active restaurant found');
    return first.id;
  }

  /**
   * List all restaurant IDs (used by background jobs that scan every restaurant).
   */
  async listAllRestaurantIds(): Promise<number[]> {
    const restaurants = await this.prisma.restaurant.findMany({ select: { id: true } });
    return restaurants.map((r) => r.id);
  }

  /**
   * Inventory Dashboard Summary Metrics & Recent Activity Feed
   */
  async getDashboard(restaurantIdParam?: number) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);

    const [
      storeItems,
      kitchenItems,
      totalItems,
      pendingRequisitionsCount,
      pendingTransfersCount,
      todayConsumptionLogs,
      recentLedgerLogs,
    ] = await Promise.all([
      this.prisma.storeInventory.findMany({
        where: { restaurantId },
        include: { item: true },
      }),
      this.prisma.kitchenInventory.findMany({
        where: { restaurantId },
        include: { item: true },
      }),
      this.prisma.inventoryItem.count({ where: { restaurantId, isActive: true } }),
      this.prisma.restaurantRequisition.count({
        where: { restaurantId, status: RequisitionStatus.PENDING },
      }),
      this.prisma.kitchenTransfer.count({
        where: { restaurantId, status: TransferStatus.PENDING },
      }),
      this.prisma.kitchenConsumptionLog.findMany({
        where: {
          restaurantId,
          timestamp: {
            gte: new Date(new Date().setHours(0, 0, 0, 0)),
          },
        },
        include: { item: true, recipe: true },
      }),
      this.prisma.inventoryTransactionLedger.findMany({
        where: { restaurantId },
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: { item: true },
      }),
    ]);

    // Calculate total values
    const storeInventoryValue = storeItems.reduce(
      (sum, s) => sum + s.availableQuantity * (s.item.costPrice || 0),
      0,
    );
    const kitchenInventoryValue = kitchenItems.reduce(
      (sum, k) => sum + k.availableQuantity * (k.item.costPrice || 0),
      0,
    );

    const lowStockItemsCount =
      storeItems.filter((s) => s.status === StockStatus.LOW_STOCK).length +
      kitchenItems.filter((k) => k.status === StockStatus.LOW_STOCK).length;

    const outOfStockItemsCount =
      storeItems.filter((s) => s.status === StockStatus.OUT_OF_STOCK).length +
      kitchenItems.filter((k) => k.status === StockStatus.OUT_OF_STOCK).length;

    const todayIngredientConsumptionCount = todayConsumptionLogs.reduce(
      (sum, log) => sum + log.quantityConsumed,
      0,
    );

    return {
      storeInventoryValue: Math.round(storeInventoryValue * 100) / 100,
      kitchenInventoryValue: Math.round(kitchenInventoryValue * 100) / 100,
      totalInventoryItems: totalItems,
      lowStockItems: lowStockItemsCount,
      outOfStockItems: outOfStockItemsCount,
      pendingRequisitions: pendingRequisitionsCount,
      pendingKitchenTransfers: pendingTransfersCount,
      todayIngredientConsumption: Math.round(todayIngredientConsumptionCount * 100) / 100,
      todayWaste: 0,
      recentActivities: recentLedgerLogs.map((log) => ({
        id: log.id,
        item: log.item.name,
        inventoryType: log.inventoryType,
        transactionType: log.transactionType,
        quantity: log.quantity,
        unit: log.unit,
        createdAt: log.createdAt,
      })),
    };
  }

  /**
   * List Store Inventory Items
   */
  async listStoreInventory(
    restaurantIdParam?: number,
    query?: { search?: string; category?: string; status?: string },
  ) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);

    const items = await this.prisma.storeInventory.findMany({
      where: {
        restaurantId,
        ...(query?.status ? { status: query.status as StockStatus } : {}),
        item: {
          ...(query?.category ? { category: query.category } : {}),
          ...(query?.search
            ? {
                name: { contains: query.search, mode: 'insensitive' },
              }
            : {}),
        },
      },
      include: {
        item: true,
      },
      orderBy: { item: { name: 'asc' } },
    });

    return items.map((s) => ({
      id: s.id,
      itemId: s.itemId,
      name: s.item.name,
      sku: s.item.sku,
      category: s.item.category,
      unit: s.item.unit,
      costPrice: s.item.costPrice,
      availableQuantity: s.availableQuantity,
      reservedQuantity: s.reservedQuantity,
      minimumStock: s.minimumStock,
      maximumStock: s.maximumStock,
      reorderLevel: s.reorderLevel,
      status: s.status,
      updatedAt: s.updatedAt,
    }));
  }

  /**
   * List Kitchen Inventory Items
   */
  async listKitchenInventory(
    restaurantIdParam?: number,
    query?: { search?: string; status?: string },
  ) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);

    const items = await this.prisma.kitchenInventory.findMany({
      where: {
        restaurantId,
        ...(query?.status ? { status: query.status as StockStatus } : {}),
        item: {
          ...(query?.search
            ? {
                name: { contains: query.search, mode: 'insensitive' },
              }
            : {}),
        },
      },
      include: {
        item: true,
      },
      orderBy: { item: { name: 'asc' } },
    });

    return items.map((k) => ({
      id: k.id,
      itemId: k.itemId,
      name: k.item.name,
      category: k.item.category,
      unit: k.item.unit,
      availableQuantity: k.availableQuantity,
      minimumStock: k.minimumStock,
      status: k.status,
      updatedAt: k.updatedAt,
    }));
  }

  /**
   * Create an Inventory Item & initialize Store + Kitchen Stock balances
   */
  async createInventoryItem(restaurantIdParam: number | undefined, dto: CreateInventoryItemDto) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);

    return this.prisma.$transaction(async (tx) => {
      const item = await tx.inventoryItem.create({
        data: {
          restaurantId,
          name: dto.name,
          sku: dto.sku,
          category: dto.category || 'General',
          unit: dto.unit || 'KG',
          costPrice: dto.costPrice || 0,
        },
      });

      const storeStock = dto.initialStoreStock || 0;
      const storeMin = dto.storeMinStock || 10;
      const storeStatus: StockStatus =
        storeStock <= 0
          ? StockStatus.OUT_OF_STOCK
          : storeStock <= storeMin
            ? StockStatus.LOW_STOCK
            : StockStatus.HEALTHY;

      await tx.storeInventory.create({
        data: {
          restaurantId,
          itemId: item.id,
          availableQuantity: storeStock,
          minimumStock: storeMin,
          maximumStock: dto.storeMaxStock || 200,
          reorderLevel: dto.storeReorderLevel || 15,
          status: storeStatus,
        },
      });

      const kitchenStock = dto.initialKitchenStock || 0;
      const kitchenMin = dto.kitchenMinStock || 5;
      const kitchenStatus: StockStatus =
        kitchenStock <= 0
          ? StockStatus.OUT_OF_STOCK
          : kitchenStock <= kitchenMin
            ? StockStatus.LOW_STOCK
            : StockStatus.HEALTHY;

      await tx.kitchenInventory.create({
        data: {
          restaurantId,
          itemId: item.id,
          availableQuantity: kitchenStock,
          minimumStock: kitchenMin,
          status: kitchenStatus,
        },
      });

      // Log store receipt ledger if stock > 0
      if (storeStock > 0) {
        await tx.inventoryTransactionLedger.create({
          data: {
            restaurantId,
            inventoryType: InventoryType.STORE,
            itemId: item.id,
            transactionType: InventoryTransactionType.STORE_RECEIVE_WAREHOUSE,
            quantity: storeStock,
            beforeQuantity: 0,
            afterQuantity: storeStock,
            unit: item.unit,
            referenceId: 'INITIAL_STOCK',
          },
        });
      }

      if (kitchenStock > 0) {
        await tx.inventoryTransactionLedger.create({
          data: {
            restaurantId,
            inventoryType: InventoryType.KITCHEN,
            itemId: item.id,
            transactionType: InventoryTransactionType.KITCHEN_RECEIVE,
            quantity: kitchenStock,
            beforeQuantity: 0,
            afterQuantity: kitchenStock,
            unit: item.unit,
            referenceId: 'INITIAL_STOCK',
          },
        });
      }

      return item;
    });
  }

  /**
   * List Recipes (Bill of Materials) for menu items
   * The local restaurant_db `recipes` table is the single source of truth for recipes (BOM).
   */
  async listRecipes(restaurantIdParam?: number) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);

    const menuItems = await this.prisma.menuItem.findMany({
      where: { restaurantId, isAvailable: true },
      select: { id: true, name: true, price: true, imageUrl: true },
    });

    const recipes = await this.prisma.recipe.findMany({
      where: { restaurantId, isActive: true },
      include: {
        menuItem: { select: { id: true, name: true, price: true, imageUrl: true } },
        ingredients: {
          include: {
            item: true,
          },
        },
      },
      orderBy: { menuItem: { name: 'asc' } },
    });

    const configuredMap = new Map(recipes.map((r) => [r.menuItemId, r]));

    return menuItems.map((m) => {
      const recipe = configuredMap.get(m.id);
      return {
        menuItemId: m.id,
        menuItemName: m.name,
        price: m.price,
        imageUrl: m.imageUrl,
        recipeId: recipe?.id ?? null,
        recipeName: recipe?.name ?? `${m.name} Recipe`,
        hasRecipe: Boolean(recipe),
        yieldQuantity: recipe?.yieldQuantity ?? 1,
        ingredients:
          recipe?.ingredients.map((ing) => ({
            id: ing.id,
            itemId: ing.itemId,
            itemName: ing.item.name,
            quantity: ing.quantity,
            unit: ing.unit,
            costPrice: ing.item.costPrice,
          })) ?? [],
      };
    });
  }

  /**
   * Create or Update Recipe for MenuItem.
   * The local restaurant_db `recipes` table is the single source of truth.
   */
  async createOrUpdateRecipe(restaurantIdParam: number | undefined, dto: CreateRecipeDto) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);

    const existingMenuItem = await this.prisma.menuItem.findUnique({
      where: { id: dto.menuItemId },
    });
    if (!existingMenuItem) throw new NotFoundException('Menu item not found');

    return this.prisma.$transaction(async (tx) => {
      let recipe = await tx.recipe.findFirst({
        where: { restaurantId, menuItemId: dto.menuItemId },
      });

      if (recipe) {
        recipe = await tx.recipe.update({
          where: { id: recipe.id },
          data: {
            name: dto.name,
            yieldQuantity: dto.yieldQuantity || 1,
            ingredients: {
              deleteMany: {},
              create: dto.ingredients.map((ing) => ({
                itemId: ing.itemId,
                quantity: ing.quantity,
                unit: ing.unit,
              })),
            },
          },
          include: { ingredients: { include: { item: true } } },
        });
      } else {
        recipe = await tx.recipe.create({
          data: {
            restaurantId,
            menuItemId: dto.menuItemId,
            name: dto.name,
            yieldQuantity: dto.yieldQuantity || 1,
            ingredients: {
              create: dto.ingredients.map((ing) => ({
                itemId: ing.itemId,
                quantity: ing.quantity,
                unit: ing.unit,
              })),
            },
          },
          include: { ingredients: { include: { item: true } } },
        });
      }

      return recipe;
    });
  }

  /**
   * Local ingredient catalog used for recipe (BOM) configuration in the admin panel.
   * The restaurant_db `inventory_items` table is the single source of truth.
   */
  private async getLocalIngredientCategories(restaurantId: number) {
    const rows = await this.prisma.inventoryItem.findMany({
      where: { restaurantId },
      select: { category: true },
      distinct: ['category'],
      orderBy: { category: 'asc' },
    });
    return rows
      .filter((r) => r.category && r.category.trim() !== '')
      .map((r, idx) => ({ id: idx + 1, name: r.category }));
  }

  async listIngredientCatalog(restaurantIdParam?: number) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);
    const categories = await this.getLocalIngredientCategories(restaurantId);
    const categoryNameToId = new Map(categories.map((c) => [c.name, c.id]));
    const items = await this.prisma.inventoryItem.findMany({
      where: { restaurantId, isActive: true },
      orderBy: { name: 'asc' },
    });
    return items.map((item) => ({
      id: item.id,
      itemId: item.id,
      name: item.name,
      sku: item.sku ?? '',
      unit: item.unit,
      category: item.category,
      categoryId: categoryNameToId.get(item.category) ?? 0,
      isActive: item.isActive,
    }));
  }

  /**
   * Local ingredient categories (used in the ingredient editor)
   */
  async listIngredientCategories(restaurantIdParam?: number) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);
    return this.getLocalIngredientCategories(restaurantId);
  }

  /**
   * Create an ingredient in the local restaurant inventory_items catalog
   */
  async createInventoryIngredient(
    restaurantIdParam: number | undefined,
    dto: CreateInventoryIngredientDto,
  ) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);
    const categories = await this.getLocalIngredientCategories(restaurantId);
    const category = categories.find((c) => c.id === dto.categoryId);
    return this.prisma.inventoryItem.create({
      data: {
        restaurantId,
        name: dto.name,
        sku: dto.sku,
        category: category?.name ?? 'General',
        unit: dto.unit,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async updateInventoryIngredient(
    restaurantIdParam: number | undefined,
    id: number,
    dto: CreateInventoryIngredientDto,
  ) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);
    const existing = await this.prisma.inventoryItem.findUnique({ where: { id } });
    if (!existing || existing.restaurantId !== restaurantId) {
      throw new NotFoundException('Ingredient not found');
    }
    const categories = await this.getLocalIngredientCategories(restaurantId);
    const category = categories.find((c) => c.id === dto.categoryId);
    return this.prisma.inventoryItem.update({
      where: { id },
      data: {
        name: dto.name,
        sku: dto.sku,
        category: category?.name ?? existing.category,
        unit: dto.unit,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async deleteInventoryIngredient(restaurantIdParam: number | undefined, id: number) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);
    const existing = await this.prisma.inventoryItem.findUnique({ where: { id } });
    if (!existing || existing.restaurantId !== restaurantId) {
      throw new NotFoundException('Ingredient not found');
    }
    // Soft delete so recipe_ingredients references remain intact.
    return this.prisma.inventoryItem.update({
      where: { id },
      data: { isActive: false },
    });
  }

  /**
   * Create Kitchen Transfer (Store -> Kitchen)
   */
  async createKitchenTransfer(
    restaurantIdParam: number | undefined,
    userId: number,
    dto: CreateKitchenTransferDto,
  ) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);
    const transferNumber = `KT-${Date.now().toString().slice(-6)}`;

    return this.prisma.kitchenTransfer.create({
      data: {
        restaurantId,
        transferNumber,
        requestedByUserId: userId,
        notes: dto.notes,
        status: TransferStatus.PENDING,
        items: {
          create: dto.items.map((i) => ({
            itemId: i.itemId,
            quantity: i.quantity,
          })),
        },
      },
      include: {
        items: { include: { item: true } },
      },
    });
  }

  /**
   * Approve & Issue Kitchen Stock Transfer
   * Business Rules:
   * - Reduce Store Inventory.
   * - Increase Kitchen Inventory.
   * - Insert transaction in Store ledger.
   * - Insert transaction in Kitchen ledger.
   * - Validate Store Low Stock -> auto-create Restaurant Requisition if store reaches min stock.
   */
  async approveKitchenTransfer(transferId: number, userId: number) {
    const transfer = await this.prisma.kitchenTransfer.findUnique({
      where: { id: transferId },
      include: { items: { include: { item: true } } },
    });

    if (!transfer) throw new NotFoundException('Kitchen transfer request not found');
    if (transfer.status !== TransferStatus.PENDING) {
      throw new BadRequestException(`Transfer is already ${transfer.status}`);
    }

    return this.prisma.$transaction(async (tx) => {
      for (const tItem of transfer.items) {
        // Fetch current Store Inventory balance
        const storeInv = await tx.storeInventory.findUnique({
          where: { itemId: tItem.itemId },
        });

        if (!storeInv || storeInv.availableQuantity < tItem.quantity) {
          throw new BadRequestException(
            `Insufficient Store stock for ingredient "${tItem.item.name}". Available: ${storeInv?.availableQuantity ?? 0}, Requested: ${tItem.quantity}`,
          );
        }

        // 1. Deduct Store Inventory
        const storeBefore = storeInv.availableQuantity;
        const storeAfter = storeBefore - tItem.quantity;
        const newStoreStatus: StockStatus =
          storeAfter <= 0
            ? StockStatus.OUT_OF_STOCK
            : storeAfter <= storeInv.minimumStock
              ? StockStatus.LOW_STOCK
              : StockStatus.HEALTHY;

        await tx.storeInventory.update({
          where: { id: storeInv.id },
          data: {
            availableQuantity: storeAfter,
            status: newStoreStatus,
          },
        });

        // Store Transaction Ledger
        await tx.inventoryTransactionLedger.create({
          data: {
            restaurantId: transfer.restaurantId,
            inventoryType: InventoryType.STORE,
            itemId: tItem.itemId,
            transactionType: InventoryTransactionType.KITCHEN_ISSUE,
            referenceId: transfer.transferNumber,
            quantity: -tItem.quantity,
            beforeQuantity: storeBefore,
            afterQuantity: storeAfter,
            unit: tItem.item.unit,
            performedByUserId: userId,
          },
        });

        // 2. Increase Kitchen Inventory
        const kitchenInv = await tx.kitchenInventory.findUnique({
          where: { itemId: tItem.itemId },
        });

        const kitchenBefore = kitchenInv?.availableQuantity ?? 0;
        const kitchenAfter = kitchenBefore + tItem.quantity;
        const kitchenMin = kitchenInv?.minimumStock ?? 0;
        const newKitchenStatus: StockStatus =
          kitchenAfter <= 0
            ? StockStatus.OUT_OF_STOCK
            : kitchenAfter <= kitchenMin
              ? StockStatus.LOW_STOCK
              : StockStatus.HEALTHY;

        if (kitchenInv) {
          await tx.kitchenInventory.update({
            where: { id: kitchenInv.id },
            data: {
              availableQuantity: kitchenAfter,
              status: newKitchenStatus,
            },
          });
        } else {
          await tx.kitchenInventory.create({
            data: {
              restaurantId: transfer.restaurantId,
              itemId: tItem.itemId,
              availableQuantity: kitchenAfter,
              minimumStock: 5,
              status: newKitchenStatus,
            },
          });
        }

        // Kitchen Transaction Ledger
        await tx.inventoryTransactionLedger.create({
          data: {
            restaurantId: transfer.restaurantId,
            inventoryType: InventoryType.KITCHEN,
            itemId: tItem.itemId,
            transactionType: InventoryTransactionType.KITCHEN_RECEIVE,
            referenceId: transfer.transferNumber,
            quantity: tItem.quantity,
            beforeQuantity: kitchenBefore,
            afterQuantity: kitchenAfter,
            unit: tItem.item.unit,
            performedByUserId: userId,
          },
        });

        // 3. Store Requisition Suggestion check: if Store stock reached low stock level
        if (
          newStoreStatus === StockStatus.LOW_STOCK ||
          newStoreStatus === StockStatus.OUT_OF_STOCK
        ) {
          const reqNum = `REQ-AUTO-${Date.now().toString().slice(-6)}`;
          await tx.restaurantRequisition.create({
            data: {
              restaurantId: transfer.restaurantId,
              requisitionNumber: reqNum,
              status: RequisitionStatus.PENDING,
              isAutoGenerated: true,
              notes: `Auto-generated requisition: Store stock for ${tItem.item.name} fell below minimum (${storeInv.minimumStock} ${tItem.item.unit})`,
              items: {
                create: [
                  {
                    itemId: tItem.itemId,
                    quantity: (storeInv.maximumStock || 100) - storeAfter,
                  },
                ],
              },
            },
          });
        }
      }

      // Update transfer status
      return tx.kitchenTransfer.update({
        where: { id: transferId },
        data: {
          status: TransferStatus.APPROVED,
          approvedByUserId: userId,
        },
        include: { items: { include: { item: true } } },
      });
    });
  }

  /**
   * List Kitchen Transfers
   */
  async listKitchenTransfers(restaurantIdParam?: number) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);

    return this.prisma.kitchenTransfer.findMany({
      where: { restaurantId },
      orderBy: { createdAt: 'desc' },
      include: {
        items: { include: { item: true } },
      },
    });
  }

  /**
   * CORE BUSINESS LOGIC: Automatic Kitchen Inventory Consumption on PREPARING order status
   */
  async consumeOrderRecipeIngredients(orderId: number) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: {
          include: {
            menuItem: {
              include: {
                recipes: {
                  where: { isActive: true },
                  include: {
                    ingredients: {
                      include: { item: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!order) {
      this.logger.warn(`Order #${orderId} not found for recipe consumption.`);
      return;
    }

    // Check if consumption already logged for this order to prevent double deduction
    const existingLogCount = await this.prisma.kitchenConsumptionLog.count({
      where: { orderId },
    });
    if (existingLogCount > 0) {
      this.logger.log(`Order #${order.orderNumber} recipe ingredients already consumed.`);
      return;
    }

    this.logger.log(`Executing automatic recipe consumption for Order #${order.orderNumber}...`);

    await this.prisma.$transaction(async (tx) => {
      for (const orderItem of order.items) {
        const recipe = orderItem.menuItem.recipes[0];
        if (!recipe || !recipe.ingredients.length) {
          this.logger.log(
            `No active recipe configured for Menu Item "${orderItem.menuItem.name}". Skipping ingredient deduction.`,
          );
          continue;
        }

        for (const ing of recipe.ingredients) {
          // Calculate requirement: (ing.quantity * orderItem.quantity) / recipe.yieldQuantity
          const totalRequirement =
            (ing.quantity * orderItem.quantity) / (recipe.yieldQuantity || 1);

          const kitchenInv = await tx.kitchenInventory.findUnique({
            where: { itemId: ing.itemId },
            include: { item: true },
          });

          const currentQty = kitchenInv?.availableQuantity ?? 0;
          const afterQty = Math.max(0, currentQty - totalRequirement);
          const minStock = kitchenInv?.minimumStock ?? 0;

          const newStatus: StockStatus =
            afterQty <= 0
              ? StockStatus.OUT_OF_STOCK
              : afterQty <= minStock
                ? StockStatus.LOW_STOCK
                : StockStatus.HEALTHY;

          // Update Kitchen Inventory
          if (kitchenInv) {
            await tx.kitchenInventory.update({
              where: { id: kitchenInv.id },
              data: {
                availableQuantity: afterQty,
                status: newStatus,
              },
            });
          } else {
            await tx.kitchenInventory.create({
              data: {
                restaurantId: order.restaurantId,
                itemId: ing.itemId,
                availableQuantity: afterQty,
                minimumStock: 5,
                status: newStatus,
              },
            });
          }

          // Write Kitchen Consumption Log
          await tx.kitchenConsumptionLog.create({
            data: {
              restaurantId: order.restaurantId,
              orderId: order.id,
              menuItemId: orderItem.menuItemId,
              recipeId: recipe.id,
              itemId: ing.itemId,
              quantityConsumed: totalRequirement,
              beforeQuantity: currentQty,
              afterQuantity: afterQty,
              unit: ing.unit,
            },
          });

          // Write Kitchen Inventory Transaction Ledger
          await tx.inventoryTransactionLedger.create({
            data: {
              restaurantId: order.restaurantId,
              inventoryType: InventoryType.KITCHEN,
              itemId: ing.itemId,
              transactionType: InventoryTransactionType.RECIPE_CONSUMPTION,
              orderId: order.id,
              recipeId: recipe.id,
              referenceId: order.orderNumber,
              quantity: -totalRequirement,
              beforeQuantity: currentQty,
              afterQuantity: afterQty,
              unit: ing.unit,
            },
          });

          // AUTOMATIC LOW STOCK DETECTION & KITCHEN TRANSFER REQUISITION SUGGESTION
          if (newStatus === StockStatus.LOW_STOCK || newStatus === StockStatus.OUT_OF_STOCK) {
            this.logger.warn(
              `Low stock detected for Kitchen Ingredient "${ing.item.name}". Auto-generating Kitchen Transfer Suggestion.`,
            );

            const transferNum = `KT-AUTO-${Date.now().toString().slice(-6)}`;
            await tx.kitchenTransfer.create({
              data: {
                restaurantId: order.restaurantId,
                transferNumber: transferNum,
                status: TransferStatus.PENDING,
                notes: `Auto-suggested transfer: Kitchen stock for "${ing.item.name}" reached low stock (${afterQty} ${ing.unit}) after Order #${order.orderNumber}`,
                items: {
                  create: [
                    {
                      itemId: ing.itemId,
                      quantity: Math.max(10, minStock * 3), // Replenish target
                    },
                  ],
                },
              },
            });
          }
        }
      }
    });

    this.logger.log(`Completed recipe consumption for Order #${order.orderNumber}.`);
  }

  /**
   * Best-effort push of an order's BOM consumption into the ERP kitchen stock
   * ledger. Quantities are computed from the local restaurant_db recipes (the
   * source of truth) and each local ingredient is mapped to an ERP ingredient
   * by name. Ingredients without an ERP match (or without an ERP connection)
   * are skipped; failures never throw.
   */
  async syncOrderConsumptionToErp(orderId: number, integration?: InventoryIntegrationService) {
    if (!integration) return;

    try {
      const order = await this.prisma.order.findUnique({
        where: { id: orderId },
        include: {
          items: {
            include: {
              menuItem: {
                include: {
                  recipes: {
                    where: { isActive: true },
                    include: { ingredients: { include: { item: true } } },
                  },
                },
              },
            },
          },
        },
      });
      if (!order || !(order.items ?? []).length) return;

      const masterIngredients: any[] = await integration.getMasterIngredients();
      const erpIngredientIdByName = new Map<string, number>();
      for (const ing of masterIngredients ?? []) {
        erpIngredientIdByName.set(
          String(ing.name ?? '')
            .trim()
            .toLowerCase(),
          ing.id,
        );
      }

      const consumption = new Map<string, { name: string; unit: string; quantity: number }>();
      for (const orderItem of order.items) {
        const recipe = orderItem.menuItem.recipes[0];
        if (!recipe) continue;
        for (const ing of recipe.ingredients) {
          const totalRequirement =
            (ing.quantity * orderItem.quantity) / (recipe.yieldQuantity || 1);
          const key = String(ing.item?.name ?? ing.itemId)
            .trim()
            .toLowerCase();
          const entry = consumption.get(key) || {
            name: String(ing.item?.name ?? ''),
            unit: ing.unit,
            quantity: 0,
          };
          entry.quantity += totalRequirement;
          consumption.set(key, entry);
        }
      }

      for (const [name, c] of consumption) {
        if (erpIngredientIdByName.has(name)) continue;
        try {
          const sku = `AUTO-RMS-${String(c.name)
            .toUpperCase()
            .replace(/[^A-Z0-9]+/g, '-')
            .slice(0, 24)}`;
          const created = await integration.createIngredient({
            sku,
            name: c.name,
            categoryId: 1,
            unit: c.unit || 'KG',
          });
          if (created?.id) erpIngredientIdByName.set(name, created.id);
        } catch (e: any) {
          this.logger.warn(`Auto-create ERP ingredient "${c.name}" failed: ${e?.message ?? e}`);
        }
      }

      const items = [...consumption.values()]
        .map((c) => ({
          ingredientId: erpIngredientIdByName.get(String(c.name).trim().toLowerCase()),
          name: c.name,
          unit: c.unit,
          quantity: c.quantity,
        }))
        .filter(
          (c) => c.ingredientId !== undefined && c.ingredientId !== null && c.quantity > 0,
        ) as Array<{ ingredientId: number; name: string; unit: string; quantity: number }>;

      if (!items.length) return;

      const skipped = [...consumption.keys()].filter((name) => !erpIngredientIdByName.has(name));
      if (skipped.length) {
        this.logger.warn(
          `ERP consumption skipped unmatched ingredient(s) for order #${order.orderNumber}: ${skipped.join(
            ', ',
          )}`,
        );
      }

      await integration.consumeRecipe(
        order.restaurantId,
        String(order.id),
        items.map((i) => ({ ingredientId: i.ingredientId, quantity: i.quantity, unit: i.unit })),
      );
    } catch (e) {
      this.logger.warn(`ERP order-consumption sync failed for order #${orderId}: ${e}`);
    }
  }

  /**
   * List Consumption History Logs
   */
  async listConsumptionHistory(restaurantIdParam?: number) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);

    const logs = await this.prisma.kitchenConsumptionLog.findMany({
      where: { restaurantId },
      orderBy: { timestamp: 'desc' },
      take: 100,
      include: {
        item: true,
        recipe: {
          include: { menuItem: true },
        },
      },
    });

    return logs.map((log) => ({
      id: log.id,
      orderId: log.orderId,
      menuItemName: log.recipe.menuItem.name,
      recipeName: log.recipe.name,
      ingredientName: log.item.name,
      quantityConsumed: log.quantityConsumed,
      unit: log.unit,
      beforeQuantity: log.beforeQuantity,
      afterQuantity: log.afterQuantity,
      timestamp: log.timestamp,
    }));
  }

  /**
   * List Transaction Ledgers
   */
  async listTransactionLedger(restaurantIdParam?: number, inventoryType?: InventoryType) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);

    return this.prisma.inventoryTransactionLedger.findMany({
      where: {
        restaurantId,
        ...(inventoryType ? { inventoryType } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        item: true,
      },
    });
  }

  /**
   * List Restaurant Requisitions (Store -> Warehouse)
   */
  async listRequisitions(restaurantIdParam?: number) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);

    return this.prisma.restaurantRequisition.findMany({
      where: { restaurantId },
      orderBy: { createdAt: 'desc' },
      include: {
        items: { include: { item: true } },
      },
    });
  }

  /**
   * Create Store -> Warehouse Requisition
   */
  async createRequisition(
    restaurantIdParam: number | undefined,
    userId: number,
    dto: CreateRequisitionDto,
  ) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);
    const requisitionNumber = `REQ-${Date.now().toString().slice(-6)}`;

    return this.prisma.restaurantRequisition.create({
      data: {
        restaurantId,
        requisitionNumber,
        requestedByUserId: userId,
        notes: dto.notes,
        status: RequisitionStatus.PENDING,
        items: {
          create: dto.items.map((i: TransferItemDto) => ({
            itemId: i.itemId,
            quantity: i.quantity,
          })),
        },
      },
      include: {
        items: { include: { item: true } },
      },
    });
  }

  /**
   * Seed Sample Inventory Items & Recipes if inventory is empty
   */
  async seedSampleInventoryData(restaurantIdParam?: number) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);

    const existingCount = await this.prisma.inventoryItem.count({ where: { restaurantId } });
    if (existingCount > 0) return { seeded: false, message: 'Inventory items already exist.' };

    const sampleItems = [
      {
        name: 'Basmati Rice',
        category: 'Grains',
        unit: 'KG',
        costPrice: 90,
        storeQty: 100,
        storeMin: 20,
        kitchenQty: 25,
        kitchenMin: 5,
      },
      {
        name: 'Chicken Breast',
        category: 'Poultry',
        unit: 'KG',
        costPrice: 220,
        storeQty: 80,
        storeMin: 15,
        kitchenQty: 18,
        kitchenMin: 5,
      },
      {
        name: 'Cooking Oil',
        category: 'Oils & Fats',
        unit: 'L',
        costPrice: 140,
        storeQty: 50,
        storeMin: 10,
        kitchenQty: 10,
        kitchenMin: 2,
      },
      {
        name: 'Table Salt',
        category: 'Spices & Condiments',
        unit: 'KG',
        costPrice: 20,
        storeQty: 30,
        storeMin: 5,
        kitchenQty: 5,
        kitchenMin: 1,
      },
      {
        name: 'Garam Masala',
        category: 'Spices & Condiments',
        unit: 'GM',
        costPrice: 0.5,
        storeQty: 5000,
        storeMin: 1000,
        kitchenQty: 1000,
        kitchenMin: 200,
      },
      {
        name: 'Fresh Vegetables',
        category: 'Produce',
        unit: 'KG',
        costPrice: 50,
        storeQty: 40,
        storeMin: 10,
        kitchenQty: 12,
        kitchenMin: 3,
      },
      {
        name: 'Paneer / Cottage Cheese',
        category: 'Dairy',
        unit: 'KG',
        costPrice: 320,
        storeQty: 25,
        storeMin: 5,
        kitchenQty: 8,
        kitchenMin: 2,
      },
    ];

    const createdItemsMap = new Map<string, number>();

    for (const item of sampleItems) {
      const created = await this.createInventoryItem(restaurantId, {
        name: item.name,
        category: item.category,
        unit: item.unit,
        costPrice: item.costPrice,
        initialStoreStock: item.storeQty,
        storeMinStock: item.storeMin,
        storeMaxStock: item.storeQty * 2,
        initialKitchenStock: item.kitchenQty,
        kitchenMinStock: item.kitchenMin,
      });
      createdItemsMap.set(item.name, created.id);
    }

    // Connect sample recipes to existing menu items
    const menuItems = await this.prisma.menuItem.findMany({ where: { restaurantId } });

    for (const menuItem of menuItems) {
      const nameLower = menuItem.name.toLowerCase();
      const ingredients: { itemId: number; quantity: number; unit: string }[] = [];

      if (nameLower.includes('biryani') || nameLower.includes('rice')) {
        const riceId = createdItemsMap.get('Basmati Rice');
        const oilId = createdItemsMap.get('Cooking Oil');
        const saltId = createdItemsMap.get('Table Salt');
        const spicesId = createdItemsMap.get('Garam Masala');

        if (riceId) ingredients.push({ itemId: riceId, quantity: 0.25, unit: 'KG' });
        if (oilId) ingredients.push({ itemId: oilId, quantity: 0.02, unit: 'L' });
        if (saltId) ingredients.push({ itemId: saltId, quantity: 0.005, unit: 'KG' });
        if (spicesId) ingredients.push({ itemId: spicesId, quantity: 10, unit: 'GM' });

        if (nameLower.includes('chicken')) {
          const chickenId = createdItemsMap.get('Chicken Breast');
          if (chickenId) ingredients.push({ itemId: chickenId, quantity: 0.2, unit: 'KG' });
        }
      } else if (nameLower.includes('paneer') || nameLower.includes('cottage')) {
        const paneerId = createdItemsMap.get('Paneer / Cottage Cheese');
        const oilId = createdItemsMap.get('Cooking Oil');
        const spicesId = createdItemsMap.get('Garam Masala');
        if (paneerId) ingredients.push({ itemId: paneerId, quantity: 0.18, unit: 'KG' });
        if (oilId) ingredients.push({ itemId: oilId, quantity: 0.03, unit: 'L' });
        if (spicesId) ingredients.push({ itemId: spicesId, quantity: 15, unit: 'GM' });
      } else {
        const vegId = createdItemsMap.get('Fresh Vegetables');
        const saltId = createdItemsMap.get('Table Salt');
        if (vegId) ingredients.push({ itemId: vegId, quantity: 0.15, unit: 'KG' });
        if (saltId) ingredients.push({ itemId: saltId, quantity: 0.003, unit: 'KG' });
      }

      if (ingredients.length > 0) {
        await this.createOrUpdateRecipe(restaurantId, {
          menuItemId: menuItem.id,
          name: `${menuItem.name} Standard Recipe`,
          yieldQuantity: 1,
          ingredients,
        });
      }
    }

    return { seeded: true, message: 'Sample inventory items and recipes seeded successfully.' };
  }

  /**
   * List kitchen preparation plans for a restaurant
   */
  async listPrepPlans(restaurantId?: number) {
    const effectiveRestaurantId = await this.getEffectiveRestaurantId(restaurantId);

    return this.prisma.kitchenPrepPlan.findMany({
      where: { restaurantId: effectiveRestaurantId },
      include: {
        items: {
          include: {
            menuItem: {
              select: { id: true, name: true, price: true, imageUrl: true, foodType: true },
            },
          },
          orderBy: { sortOrder: 'asc' },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  /**
   * Fetch a single preparation plan by id
   */
  async getPrepPlan(id: number) {
    const plan = await this.prisma.kitchenPrepPlan.findUnique({
      where: { id },
      include: {
        items: {
          include: {
            menuItem: {
              select: { id: true, name: true, price: true, imageUrl: true, foodType: true },
            },
          },
          orderBy: { sortOrder: 'asc' },
        },
      },
    });

    if (!plan) throw new NotFoundException('Preparation plan not found');
    return plan;
  }

  /**
   * Validate that menu item IDs exist within a restaurant
   */
  private async assertMenuItemsBelongToRestaurant(
    restaurantId: number,
    items: { menuItemId: number }[],
  ) {
    const ids = [...new Set(items.map((i) => i.menuItemId))];
    const count = await this.prisma.menuItem.count({
      where: { id: { in: ids }, restaurantId },
    });
    if (count !== ids.length) {
      throw new BadRequestException('One or more menu items do not belong to this restaurant');
    }
  }

  /**
   * Create a kitchen preparation plan
   */
  async createPrepPlan(
    restaurantIdParam: number | undefined,
    userId: number,
    dto: CreatePrepPlanDto,
    integration?: InventoryIntegrationService,
  ) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);

    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('At least one menu item is required');
    }
    await this.assertMenuItemsBelongToRestaurant(restaurantId, dto.items);

    const startDate = new Date(dto.startDate);
    startDate.setHours(0, 0, 0, 0);
    let endDate = dto.endDate ? new Date(dto.endDate) : new Date(startDate);
    endDate.setHours(0, 0, 0, 0);
    if (endDate < startDate) endDate = startDate;

    const totalDays = Math.floor((endDate.getTime() - startDate.getTime()) / 86400000) + 1;

    const plan = await this.prisma.kitchenPrepPlan.create({
      data: {
        restaurantId,
        name: dto.name,
        notes: dto.notes,
        status: dto.status ?? 'DRAFT',
        startDate,
        endDate,
        repeatDaily: dto.repeatDaily ?? true,
        totalDays,
        createdByUserId: userId,
        items: {
          create: dto.items.map((item, index) => ({
            menuItemId: item.menuItemId,
            plannedQuantity: item.plannedQuantity ?? 1,
            sortOrder: index,
          })),
        },
      },
      include: {
        items: {
          include: {
            menuItem: {
              select: { id: true, name: true, price: true, imageUrl: true, foodType: true },
            },
          },
          orderBy: { sortOrder: 'asc' },
        },
      },
    });

    if ((dto.status ?? 'DRAFT') === PrepPlanStatus.ACTIVE) {
      await this.autoCreateKitchenRequestForPlan(plan.restaurantId, userId, plan, integration);
    }

    return plan;
  }

  /**
   * Update an existing kitchen preparation plan
   */
  async updatePrepPlan(
    id: number,
    userId: number,
    dto: UpdatePrepPlanDto,
    integration?: InventoryIntegrationService,
  ) {
    const existing = await this.prisma.kitchenPrepPlan.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Preparation plan not found');

    const wasActive = existing.status === PrepPlanStatus.ACTIVE;

    const data: any = { updatedByUserId: userId };
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.notes !== undefined) data.notes = dto.notes;
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.repeatDaily !== undefined) data.repeatDaily = dto.repeatDaily;

    const startDate = dto.startDate ? new Date(dto.startDate) : existing.startDate;
    startDate.setHours(0, 0, 0, 0);
    const endDate = dto.endDate ? new Date(dto.endDate) : existing.endDate;
    endDate.setHours(0, 0, 0, 0);

    if (startDate !== existing.startDate) data.startDate = startDate;
    if (endDate !== existing.endDate) data.endDate = endDate;
    data.totalDays = Math.floor((endDate.getTime() - startDate.getTime()) / 86400000) + 1;

    if (dto.items !== undefined) {
      if (dto.items.length === 0) {
        throw new BadRequestException('At least one menu item is required');
      }
      await this.assertMenuItemsBelongToRestaurant(existing.restaurantId, dto.items);
      data.items = {
        deleteMany: {},
        create: dto.items.map((item, index) => ({
          menuItemId: item.menuItemId,
          plannedQuantity: item.plannedQuantity ?? 1,
          sortOrder: index,
        })),
      };
    }

    const updated = await this.prisma.kitchenPrepPlan.update({
      where: { id },
      data,
      include: {
        items: {
          include: {
            menuItem: {
              select: { id: true, name: true, price: true, imageUrl: true, foodType: true },
            },
          },
          orderBy: { sortOrder: 'asc' },
        },
      },
    });

    if (!wasActive && updated.status === PrepPlanStatus.ACTIVE) {
      await this.autoCreateKitchenRequestForPlan(
        updated.restaurantId,
        userId,
        updated,
        integration,
      );
    }

    return updated;
  }

  /**
   * Update plan status (DRAFT / ACTIVE / COMPLETED / CANCELLED)
   */
  async updatePrepPlanStatus(
    id: number,
    status: PrepPlanStatus,
    userId: number,
    integration?: InventoryIntegrationService,
  ) {
    const existing = await this.prisma.kitchenPrepPlan.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Preparation plan not found');

    const updated = await this.prisma.kitchenPrepPlan.update({
      where: { id },
      data: { status, updatedByUserId: userId },
      include: { items: true },
    });

    if (status === PrepPlanStatus.ACTIVE && existing.status !== PrepPlanStatus.ACTIVE) {
      await this.autoCreateKitchenRequestForPlan(
        updated.restaurantId,
        userId,
        updated,
        integration,
      );
    }

    return updated;
  }

  /**
   * Delete a kitchen preparation plan
   */
  async deletePrepPlan(id: number) {
    const existing = await this.prisma.kitchenPrepPlan.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Preparation plan not found');

    await this.prisma.kitchenPrepPlan.delete({ where: { id } });
    return { deleted: true, id };
  }

  /**
   * Get the daily auto-requisition setting for a restaurant.
   */
  async getPrepPlanInventorySetting(restaurantIdParam?: number) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);
    const setting = await this.prisma.prepPlanInventorySetting.findUnique({
      where: { restaurantId },
    });
    return (
      setting ?? {
        restaurantId,
        enabled: false,
        checkTime: '08:00',
        lastRunDate: null,
        lastRunSummary: null,
      }
    );
  }

  /**
   * Create or update the daily auto-requisition setting for a restaurant.
   */
  async updatePrepPlanInventorySetting(
    restaurantIdParam: number | undefined,
    dto: UpdatePrepPlanInventorySettingDto,
  ) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);

    const data: { enabled?: boolean; checkTime?: string } = {};
    if (dto.enabled !== undefined) data.enabled = dto.enabled;
    if (dto.checkTime !== undefined) data.checkTime = dto.checkTime;

    return this.prisma.prepPlanInventorySetting.upsert({
      where: { restaurantId },
      create: {
        restaurantId,
        enabled: dto.enabled ?? false,
        checkTime: dto.checkTime ?? '08:00',
      },
      update: data,
    });
  }

  /**
   * List enabled auto-requisition settings (used by the daily scheduler).
   */
  async listEnabledPrepPlanInventorySettings() {
    return this.prisma.prepPlanInventorySetting.findMany({ where: { enabled: true } });
  }

  /**
   * Run the daily kitchen shortfall check for a restaurant:
   *  - Collects all ACTIVE prep plans covering today
   *  - Computes the exact per-day ingredient requirement (from ERP recipes)
   *  - Compares against current kitchen inventory
   *  - Creates an auto store request (restaurant → central warehouse) for the shortfall
   */
  async runPrepPlanRequisitionCheck(
    restaurantIdParam: number | undefined,
    integration?: InventoryIntegrationService,
    options: { manual?: boolean } = {},
  ) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);
    const now = new Date();
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date(todayStart);
    todayEnd.setHours(23, 59, 59, 999);
    const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate(),
    ).padStart(2, '0')}`;

    const plans = await this.prisma.kitchenPrepPlan.findMany({
      where: {
        restaurantId,
        status: PrepPlanStatus.ACTIVE,
        startDate: { lte: todayEnd },
        endDate: { gte: todayStart },
      },
      include: { items: true },
      orderBy: { startDate: 'asc' },
    });

    const summary: any = {
      restaurantId,
      date: dateKey,
      manual: options.manual ?? false,
      activePlans: plans.length,
      itemsChecked: 0,
      shortfalls: [],
      requestNumber: null,
      message: '',
    };

    if (plans.length === 0) {
      summary.message = 'No active prep plans cover today; nothing to check.';
      await this.recordPrepPlanInventoryRun(restaurantId, summary);
      return summary;
    }

    const quantityByMenuItem = plans.reduce<Map<number, number>>((map, plan) => {
      for (const item of plan.items) {
        map.set(item.menuItemId, (map.get(item.menuItemId) ?? 0) + (item.plannedQuantity ?? 1));
      }
      return map;
    }, new Map());

    const items = [...quantityByMenuItem.entries()].map(([menuItemId, plannedQuantity]) => ({
      menuItemId,
      plannedQuantity,
    }));

    const availability = await this.checkPrepPlanAvailability(restaurantId, items, integration, 1);

    const shortfalls = (availability.ingredients ?? [])
      .map((ing: any) => {
        const needed = Math.round(Number(ing.neededForPlan ?? 0) * 100) / 100;
        const available = Math.round(Number(ing.kitchenStock ?? 0) * 100) / 100;
        const shortfall = Math.round(Number(ing.deficit ?? 0) * 100) / 100;
        return {
          erpIngredientId: ing.erpIngredientId,
          ingredientId: ing.itemId,
          name: ing.name,
          unit: ing.unit,
          needed,
          available,
          shortfall,
        };
      })
      .filter((s: any) => s.shortfall > 0);

    summary.itemsChecked = (availability.ingredients ?? []).length;
    summary.shortfalls = shortfalls;

    if (shortfalls.length > 0 && integration) {
      const unmapped = shortfalls.filter((s: any) => !s.erpIngredientId);
      if (unmapped.length > 0) {
        this.logger.warn(
          `Skipping ${unmapped.length} shortfall ingredient(s) with no ERP master match: ${unmapped
            .map((s: any) => s.name)
            .join(', ')}`,
        );
      }
      const erpItems = shortfalls
        .filter((s: any) => s.erpIngredientId)
        .map((s: any) => ({ ingredientId: s.erpIngredientId, quantity: s.shortfall }));
      if (erpItems.length > 0) {
        const created = await integration.createKitchenRequest(
          restaurantId,
          integration.serviceAccountUserId,
          {
            notes: `Auto-generated daily replenishment check ${dateKey}: kitchen shortfall for active preparation plans.`,
            requestSource: 'AUTO',
            items: erpItems,
          },
        );
        summary.requestNumber = created?.requestNumber ?? null;
        summary.message = `Auto kitchen request ${summary.requestNumber} created for ${erpItems.length} short ingredient(s).`;
      } else {
        summary.message = `${unmapped.length} ingredient(s) below today's requirement, but none could be mapped to the Warehouse ERP catalog.`;
      }
    } else if (shortfalls.length > 0) {
      summary.message = `${shortfalls.length} ingredient(s) below today's requirement, but no Warehouse ERP connection to raise the request.`;
    } else {
      summary.message = "Kitchen stock covers today's full requirement; no shortfall.";
    }

    await this.recordPrepPlanInventoryRun(restaurantId, summary);
    return summary;
  }

  private async recordPrepPlanInventoryRun(restaurantId: number, summary: any) {
    try {
      const { activePlans, itemsChecked, shortfalls, requestNumber, message } = summary;
      await this.prisma.prepPlanInventorySetting.upsert({
        where: { restaurantId },
        create: {
          restaurantId,
          enabled: false,
          checkTime: '08:00',
          lastRunDate: new Date(),
          lastRunSummary: JSON.stringify({
            activePlans,
            itemsChecked,
            shortfallCount: shortfalls.length,
            requestNumber,
            message,
          }),
        },
        update: {
          lastRunDate: new Date(),
          lastRunSummary: JSON.stringify({
            activePlans,
            itemsChecked,
            shortfallCount: shortfalls.length,
            requestNumber,
            message,
          }),
        },
      });
    } catch (error: any) {
      this.logger.warn(
        `Failed to record auto-requisition run for restaurant ${restaurantId}: ${error?.message}`,
      );
    }
  }

  /**
   * When a prep plan becomes ACTIVE, auto-generate a Kitchen Request in the ERP
   * for the total ingredient quantities the plan will consume (per plan day).
   * Failures are logged but never block plan activation.
   */
  private async autoCreateKitchenRequestForPlan(
    restaurantId: number,
    userId: number,
    plan: {
      id: number;
      name: string;
      totalDays: number;
      items: { menuItemId: number; plannedQuantity: number }[];
    },
    integration?: InventoryIntegrationService,
  ) {
    if (!integration) return;

    try {
      const availability = await this.checkPrepPlanAvailability(
        restaurantId,
        plan.items.map((i) => ({
          menuItemId: i.menuItemId,
          plannedQuantity: i.plannedQuantity ?? 1,
        })),
        integration,
        plan.totalDays,
      );

      const items = (availability.ingredients ?? [])
        .filter((ing: any) => ing.itemId != null && (ing.neededForPlan ?? 0) > 0)
        .map((ing: any) => ({
          ingredientId: ing.itemId,
          quantity: Math.round(Number(ing.neededForPlan) * 100) / 100,
        }));

      if (items.length === 0) {
        this.logger.warn(
          `No mappable recipe (BOM) ingredients for prep plan #${plan.id}; skipping auto kitchen request`,
        );
        return;
      }

      await integration.createKitchenRequest(restaurantId, userId, {
        notes: `Auto-generated from preparation plan "${plan.name}" (${plan.totalDays} day${
          plan.totalDays > 1 ? 's' : ''
        }).`,
        requestSource: 'AUTO',
        items,
      });

      this.logger.log(
        `Auto kitchen request created for prep plan #${plan.id} (${items.length} ingredients)`,
      );
    } catch (error: any) {
      this.logger.warn(
        `Failed to auto-create kitchen request for prep plan #${plan.id}: ${
          error?.message || error
        }`,
      );
    }
  }

  /**
   * Check ingredient availability for a set of planned menu items.
   * Recipes come exclusively from the local restaurant_db `recipes` table;
   * stock levels prefer the ERP kitchen inventory (matched by ingredient
   * name) and fall back to the local RMS kitchen inventory when absent.
   */
  async checkPrepPlanAvailability(
    restaurantIdParam: number | undefined,
    items: { menuItemId: number; plannedQuantity: number }[],
    integration?: InventoryIntegrationService,
    days = 1,
  ) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);
    const planDays = Math.max(1, Number(days) || 1);

    const localStockByItemId = new Map<number, { qty: number; unit?: string }>();
    const localStock = await this.prisma.kitchenInventory.findMany({
      where: { restaurantId },
    });
    for (const k of localStock) {
      localStockByItemId.set(k.itemId, { qty: k.availableQuantity ?? 0 });
    }

    const stockByName = new Map<string, { qty: number; unit?: string }>();
    const erpIngredientIdByName = new Map<string, number>();
    if (integration) {
      try {
        const erpKitchen = await integration.getKitchenInventory(restaurantId);
        for (const k of erpKitchen ?? []) {
          const name = String(k.ingredient?.name ?? '')
            .trim()
            .toLowerCase();
          if (name) stockByName.set(name, { qty: k.availableQuantity ?? 0 });
        }
      } catch (e) {
        this.logger.warn(`ERP kitchen stock fetch failed for availability: ${e}`);
      }
      try {
        const master = await integration.getMasterIngredients();
        for (const ing of master ?? []) {
          erpIngredientIdByName.set(
            String(ing.name ?? '')
              .trim()
              .toLowerCase(),
            ing.id,
          );
        }
      } catch (e) {
        this.logger.warn(`ERP master ingredient fetch failed for availability: ${e}`);
      }
    }

    const stockFor = (itemId: number, name: string) => {
      const byName = stockByName.get(String(name).trim().toLowerCase());
      if (byName !== undefined) return byName.qty ?? 0;
      return localStockByItemId.get(itemId)?.qty ?? 0;
    };

    const ingredientAggregate = new Map<
      string,
      {
        name: string;
        needed: number;
        unit: string;
        itemId: number;
        current: number | null;
        erpIngredientId?: number;
      }
    >();
    const aggKey = (itemId: number, name: string) =>
      `${itemId}|${String(name).trim().toLowerCase()}`;

    const results: any[] = [];
    let totalAvailable = 0;
    let totalShort = 0;
    let totalNoRecipe = 0;

    for (const planned of items) {
      const menuItem = await this.prisma.menuItem.findUnique({
        where: { id: planned.menuItemId },
        select: { id: true, name: true, price: true, foodType: true },
      });

      if (!menuItem) continue;
      const quantity = planned.plannedQuantity ?? 1;

      const recipe = await this.prisma.recipe.findFirst({
        where: { restaurantId, menuItemId: menuItem.id, isActive: true },
        include: { ingredients: { include: { item: true } } },
      });

      if (!recipe) {
        totalNoRecipe += 1;
        results.push({
          menuItemId: menuItem.id,
          menuItemName: menuItem.name,
          price: menuItem.price,
          foodType: menuItem.foodType,
          plannedQuantity: quantity,
          hasRecipe: false,
          available: false,
          status: 'NO_RECIPE',
          message: 'No recipe (BOM) mapped for this menu item. Configure it in Recipes (BOM).',
          ingredientChecks: [],
        });
        continue;
      }

      let available = true;
      const checks: any[] = [];
      for (const ing of recipe.ingredients) {
        const needed = ing.quantity * quantity * planDays;
        const current = stockFor(ing.itemId, ing.item.name);
        const ok = current >= needed;
        if (!ok) available = false;

        checks.push({
          ingredientId: ing.itemId,
          name: ing.item.name,
          unit: ing.unit,
          perPortion: ing.quantity,
          needed,
          available: current,
          status: ok,
        });

        const key = aggKey(ing.itemId, ing.item.name);
        const agg = ingredientAggregate.get(key) || {
          name: ing.item.name,
          unit: ing.unit,
          needed: 0,
          itemId: ing.itemId,
          current: null,
        };
        agg.needed += needed;
        if (agg.current === null) agg.current = current;
        if (agg.erpIngredientId === undefined) {
          agg.erpIngredientId = erpIngredientIdByName.get(
            String(ing.item.name).trim().toLowerCase(),
          );
        }
        ingredientAggregate.set(key, agg);
      }

      if (available) totalAvailable += 1;
      else totalShort += 1;

      results.push({
        menuItemId: menuItem.id,
        menuItemName: menuItem.name,
        price: menuItem.price,
        foodType: menuItem.foodType,
        plannedQuantity: quantity,
        hasRecipe: true,
        available,
        status: available ? 'AVAILABLE' : 'INSUFFICIENT',
        ingredientChecks: checks,
      });
    }

    if (integration) {
      for (const agg of ingredientAggregate.values()) {
        if (agg.erpIngredientId !== undefined) continue;
        try {
          const sku = `AUTO-RMS-${String(agg.name)
            .toUpperCase()
            .replace(/[^A-Z0-9]+/g, '-')
            .slice(0, 24)}`;
          const created = await integration.createIngredient({
            sku,
            name: agg.name,
            categoryId: 1,
            unit: agg.unit || 'KG',
          });
          if (created?.id) {
            agg.erpIngredientId = created.id;
            erpIngredientIdByName.set(String(agg.name).trim().toLowerCase(), created.id);
          }
        } catch (e: any) {
          this.logger.warn(`Auto-create ERP ingredient "${agg.name}" failed: ${e?.message ?? e}`);
        }
      }
    }

    const ingredients = [...ingredientAggregate.values()].map((agg) => ({
      itemId: agg.itemId,
      name: agg.name,
      unit: agg.unit,
      erpIngredientId: agg.erpIngredientId,
      perDay: Math.round((agg.needed / planDays) * 100) / 100,
      neededForPlan: Math.round(agg.needed * 100) / 100,
      kitchenStock: Math.round((agg.current ?? 0) * 100) / 100,
      status: (agg.current ?? 0) >= agg.needed,
      deficit: Math.max(0, Math.round((agg.needed - (agg.current ?? 0)) * 100) / 100),
    }));

    return {
      restaurantId,
      days: planDays,
      summary: {
        itemsChecked: results.length,
        available: totalAvailable,
        insufficient: totalShort,
        noRecipe: totalNoRecipe,
      },
      items: results,
      ingredients,
    };
  }

  /**
   * Mirror ERP kitchen data into the local restaurant_db tables so the
   * local store stays consistent with the ERP (single source of truth).
   * Copies kitchen stock (kitchen_inventories) and kitchen transfers
   * (kitchen_transfers + kitchen_transfer_items). ERP ingredients are
   * resolved to local inventory items by name (case-insensitive trim).
   */
  async mirrorKitchenFromErp(
    restaurantIdParam: number | undefined,
    integration?: InventoryIntegrationService,
  ) {
    const restaurantId = await this.getEffectiveRestaurantId(restaurantIdParam);

    const localItems = await this.prisma.inventoryItem.findMany({
      where: { restaurantId },
    });
    const itemIdByName = new Map<string, number>();
    for (const item of localItems) {
      itemIdByName.set(String(item.name).trim().toLowerCase(), item.id);
    }

    const resolveItemId = (ingredient?: { name?: string } | null): number | undefined => {
      if (!ingredient?.name) return undefined;
      return itemIdByName.get(String(ingredient.name).trim().toLowerCase());
    };

    const summary: {
      restaurantId: number;
      kitchenStockSynced: number;
      transfersSynced: number;
      transferItemsSynced: number;
      skipped: string[];
    } = {
      restaurantId,
      kitchenStockSynced: 0,
      transfersSynced: 0,
      transferItemsSynced: 0,
      skipped: [],
    };

    if (!integration) {
      summary.skipped.push('ERP integration unavailable');
      return summary;
    }

    // 1. Kitchen stock snapshot
    const erpKitchen: any[] = (await integration.getKitchenInventory(restaurantId)) ?? [];
    for (const stock of erpKitchen) {
      const itemId = resolveItemId(stock.ingredient);
      if (!itemId) {
        summary.skipped.push(`stock:${stock.ingredient?.name ?? stock.ingredientId}`);
        continue;
      }
      await this.prisma.kitchenInventory.upsert({
        where: { itemId },
        create: {
          restaurantId,
          itemId,
          availableQuantity: stock.availableQuantity ?? 0,
          minimumStock: stock.minimumStock ?? 0,
          status: (stock.status ?? StockStatus.HEALTHY) as StockStatus,
        },
        update: {
          availableQuantity: stock.availableQuantity ?? 0,
          minimumStock: stock.minimumStock ?? 0,
          status: (stock.status ?? StockStatus.HEALTHY) as StockStatus,
        },
      });
      summary.kitchenStockSynced++;
    }

    // 2. Kitchen transfers + items
    const erpTransfers: any[] = (await integration.getKitchenTransfers(restaurantId)) ?? [];
    for (const t of erpTransfers) {
      const mappedItems = (t.items ?? [])
        .map((ti: any) => {
          const itemId = resolveItemId(ti.ingredient);
          return itemId ? { itemId, quantity: ti.quantity ?? 0 } : null;
        })
        .filter((m: any) => m !== null);

      const transfer = await this.prisma.kitchenTransfer.upsert({
        where: { transferNumber: t.transferNumber },
        create: {
          transferNumber: t.transferNumber,
          restaurantId,
          status: (t.status ?? TransferStatus.PENDING) as TransferStatus,
          notes: t.notes ?? null,
          createdAt: t.createdAt ? new Date(t.createdAt) : new Date(),
          updatedAt: t.updatedAt ? new Date(t.updatedAt) : new Date(),
        },
        update: {
          status: (t.status ?? TransferStatus.PENDING) as TransferStatus,
          notes: t.notes ?? null,
          updatedAt: t.updatedAt ? new Date(t.updatedAt) : new Date(),
        },
      });

      await this.prisma.kitchenTransferItem.deleteMany({
        where: { transferId: transfer.id },
      });
      if (mappedItems.length) {
        await this.prisma.kitchenTransferItem.createMany({
          data: mappedItems.map((m: { itemId: number; quantity: number }) => ({
            transferId: transfer.id,
            itemId: m.itemId,
            quantity: m.quantity,
          })),
        });
      }
      summary.transfersSynced++;
      summary.transferItemsSynced += mappedItems.length;
    }

    return summary;
  }
}
