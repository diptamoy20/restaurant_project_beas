import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { InventoryType, PrepPlanStatus } from '@prisma/client';

import { KitchenDisplayOrderDto } from '../orders/dto/kitchen-display.dto';
import { OrdersService } from '../orders/orders.service';
import { CreateInventoryIngredientDto } from './dto/create-inventory-ingredient.dto';
import { CreateInventoryItemDto } from './dto/create-inventory-item.dto';
import { CreateKitchenTransferDto } from './dto/create-kitchen-transfer.dto';
import { CreatePrepPlanDto, PrepPlanItemDto, UpdatePrepPlanDto } from './dto/create-prep-plan.dto';
import { CreateRecipeDto } from './dto/create-recipe.dto';
import { CreateRequisitionDto } from './dto/create-requisition.dto';
import { UpdatePrepPlanInventorySettingDto } from './dto/update-prep-plan-inventory-setting.dto';
import { InventoryIntegrationService } from './inventory-integration.service';
import { InventoryService } from './inventory.service';
import { ApiStandardErrorResponses } from '../../common/decorators/api-standard-error-responses.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { Role } from '../../common/enums/role.enum';
import { AuthenticatedUser } from '../auth/auth.types';

@Controller('inventory')
@Roles(Role.ADMIN, Role.MANAGER)
@ApiTags('Inventory Management')
@ApiBearerAuth('access-token')
@ApiStandardErrorResponses({ unauthorized: true, forbidden: true })
export class InventoryController {
  constructor(
    private readonly inventoryService: InventoryService,
    private readonly integrationService: InventoryIntegrationService,
    private readonly ordersService: OrdersService,
  ) {}

  @Get('kitchen-display')
  @ApiOperation({ summary: 'List active kitchen display (KDS) orders for a restaurant' })
  @ApiOkResponse({ type: KitchenDisplayOrderDto, isArray: true })
  listKitchenDisplayOrders(@Query('restaurantId') restaurantId?: number) {
    if (restaurantId) {
      return this.ordersService.getKitchenDisplayOrders(Number(restaurantId));
    }
    return [];
  }

  @Get('dashboard')
  @ApiOperation({ summary: 'Get ERP Inventory Dashboard analytics and summary metrics' })
  async getDashboard(@Query('restaurantId') restaurantId?: number) {
    if (restaurantId) {
      return this.integrationService.getDashboard(Number(restaurantId));
    }
    return this.inventoryService.getDashboard();
  }

  @Get('store')
  @ApiOperation({ summary: 'List Store Inventory items, stock levels, and status' })
  async listStoreInventory(
    @Query('restaurantId') restaurantId?: number,
    @Query('search') search?: string,
    @Query('category') category?: string,
    @Query('status') status?: string,
  ) {
    if (restaurantId) {
      const data = await this.integrationService.getStoreInventory(Number(restaurantId));
      return data
        .filter((s: any) => {
          const cat = s.ingredient?.category?.name || '';
          if (category && cat !== category) return false;
          if (status && s.status !== status) return false;
          const itemName = s.ingredient?.name || '';
          if (search && !itemName.toLowerCase().includes(search.toLowerCase())) return false;
          return true;
        })
        .map((s: any) => ({
          id: s.id,
          itemId: s.ingredientId,
          name: s.ingredient?.name || '',
          sku: s.ingredient?.sku || '',
          category: s.ingredient?.category?.name || '',
          unit: s.ingredient?.unit || '',
          availableQuantity: s.availableQuantity,
          reservedQuantity: s.reservedQuantity,
          minimumStock: s.minimumStock,
          maximumStock: s.maximumStock,
          reorderLevel: s.reorderLevel,
          status: s.status,
          updatedAt: s.updatedAt,
        }));
    }
    return this.inventoryService.listStoreInventory(
      restaurantId ? Number(restaurantId) : undefined,
      { search, category, status },
    );
  }

  @Get('kitchen')
  @ApiOperation({ summary: 'List Kitchen Operational Inventory items and stock levels (from ERP)' })
  async listKitchenInventory(
    @Query('restaurantId') restaurantId?: number,
    @Query('search') search?: string,
    @Query('status') status?: string,
  ) {
    if (restaurantId) {
      const data = await this.integrationService.getKitchenInventory(Number(restaurantId));
      return data.map((k: any) => ({
        id: k.id,
        ingredientId: k.ingredientId,
        name: k.ingredient?.name || '',
        category: k.ingredient?.category?.name || '',
        unit: k.ingredient?.unit || '',
        availableQuantity: k.availableQuantity,
        minimumStock: k.minimumStock,
        status: k.status,
        updatedAt: k.updatedAt,
      }));
    }
    return this.inventoryService.listKitchenInventory(
      restaurantId ? Number(restaurantId) : undefined,
      { search, status },
    );
  }

  @Post('items')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Create new inventory ingredient item and initialize store/kitchen balances',
  })
  createInventoryItem(
    @Body() dto: CreateInventoryItemDto,
    @Query('restaurantId') restaurantId?: number,
  ) {
    return this.inventoryService.createInventoryItem(
      restaurantId ? Number(restaurantId) : undefined,
      dto,
    );
  }

  @Get('recipes')
  @ApiOperation({ summary: 'List Bill of Materials (Recipes) for menu items' })
  listRecipes(@Query('restaurantId') restaurantId?: number) {
    return this.inventoryService.listRecipes(restaurantId ? Number(restaurantId) : undefined);
  }

  @Post('recipes')
  @ApiOperation({ summary: 'Create or update Recipe (BOM) for a menu item' })
  createOrUpdateRecipe(@Body() dto: CreateRecipeDto, @Query('restaurantId') restaurantId?: number) {
    return this.inventoryService.createOrUpdateRecipe(
      restaurantId ? Number(restaurantId) : undefined,
      dto,
    );
  }

  @Get('ingredients')
  @ApiOperation({ summary: 'List restaurant ingredient catalog (for recipe BOM configuration)' })
  listIngredientCatalog(@Query('restaurantId') restaurantId?: number) {
    return this.inventoryService.listIngredientCatalog(
      restaurantId ? Number(restaurantId) : undefined,
    );
  }

  @Get('ingredients/categories')
  @ApiOperation({ summary: 'List restaurant ingredient categories' })
  listIngredientCategories() {
    return this.integrationService.getIngredientCategories();
  }

  private async resolveMasterIngredientCategoryName(categoryId: number): Promise<string> {
    const categories = await this.integrationService.getIngredientCategories();
    const category = categories.find((item) => Number(item.id) === categoryId);
    if (!category) {
      throw new BadRequestException('Selected category was not found in Inventory Management.');
    }
    return category.name;
  }

  @Post('ingredients')
  @HttpCode(201)
  @ApiOperation({ summary: 'Create an ingredient in the restaurant inventory catalog' })
  async createInventoryIngredient(
    @Body() dto: CreateInventoryIngredientDto,
    @Query('restaurantId') restaurantId?: number,
  ) {
    const categoryName = await this.resolveMasterIngredientCategoryName(dto.categoryId);
    return this.inventoryService.createInventoryIngredient(
      restaurantId ? Number(restaurantId) : undefined,
      dto,
      categoryName,
    );
  }

  @Put('ingredients/:id')
  @ApiOperation({ summary: 'Update an ingredient in the restaurant inventory catalog' })
  async updateInventoryIngredient(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateInventoryIngredientDto,
    @Query('restaurantId') restaurantId?: number,
  ) {
    const categoryName = await this.resolveMasterIngredientCategoryName(dto.categoryId);
    return this.inventoryService.updateInventoryIngredient(
      restaurantId ? Number(restaurantId) : undefined,
      id,
      dto,
      categoryName,
    );
  }

  @Delete('ingredients/:id')
  @ApiOperation({ summary: 'Delete an ingredient from the restaurant inventory catalog' })
  deleteInventoryIngredient(
    @Param('id', ParseIntPipe) id: number,
    @Query('restaurantId') restaurantId?: number,
  ) {
    return this.inventoryService.deleteInventoryIngredient(
      restaurantId ? Number(restaurantId) : undefined,
      id,
    );
  }

  @Get('transfers')
  @ApiOperation({ summary: 'List Kitchen Requests (from ERP — the single source of truth)' })
  async listKitchenTransfers(@Query('restaurantId') restaurantId?: number) {
    if (restaurantId) {
      return this.integrationService.getKitchenRequests(Number(restaurantId));
    }
    return [];
  }

  @Post('transfers')
  @HttpCode(201)
  @ApiOperation({ summary: 'Create Kitchen Request in ERP (kitchen → store)' })
  async createKitchenTransfer(
    @Body() dto: CreateKitchenTransferDto,
    @Req() req: { user: AuthenticatedUser },
  ) {
    const restaurantId = dto.restaurantId;
    if (!restaurantId) {
      throw new Error('restaurantId is required');
    }
    return this.integrationService.createKitchenRequest(restaurantId, req.user.id, {
      notes: dto.notes,
      items: dto.items.map((i) => ({ ingredientId: i.itemId, quantity: i.quantity })),
    });
  }

  @Post('transfers/:id/approve')
  @ApiOperation({
    summary: 'Approve & Issue Kitchen Stock Transfer (deprecated — approval happens in ERP)',
  })
  async approveKitchenTransfer(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: AuthenticatedUser },
  ) {
    return this.integrationService.approveTransfer(id);
  }

  @Get('consumption')
  @ApiOperation({ summary: 'List Kitchen Consumption Audit History Logs (from ERP)' })
  async listConsumptionHistory(@Query('restaurantId') restaurantId?: number) {
    if (restaurantId) {
      const data = await this.integrationService.getConsumption(Number(restaurantId));
      return data.map((c: any) => ({
        id: c.id,
        ingredientName: c.ingredient?.name,
        quantity: c.quantity,
        unit: c.unit,
        beforeQuantity: c.beforeQuantity,
        afterQuantity: c.afterQuantity,
        referenceId: c.referenceId,
        timestamp: c.timestamp,
      }));
    }
    return this.inventoryService.listConsumptionHistory(
      restaurantId ? Number(restaurantId) : undefined,
    );
  }

  @Get('ledger')
  @ApiOperation({ summary: 'List Inventory Transaction Ledgers' })
  listTransactionLedger(
    @Query('restaurantId') restaurantId?: number,
    @Query('inventoryType') inventoryType?: InventoryType,
  ) {
    return this.inventoryService.listTransactionLedger(
      restaurantId ? Number(restaurantId) : undefined,
      inventoryType,
    );
  }

  @Get('requisitions')
  @ApiOperation({ summary: 'List Store Requisitions (Store to Warehouse ERP)' })
  listRequisitions(@Query('restaurantId') restaurantId?: number) {
    return this.inventoryService.listRequisitions(restaurantId ? Number(restaurantId) : undefined);
  }

  @Post('requisitions')
  @HttpCode(201)
  @ApiOperation({ summary: 'Create Store Requisition (Store to Warehouse ERP)' })
  createRequisition(
    @Body() dto: CreateRequisitionDto,
    @Req() req: { user: AuthenticatedUser },
    @Query('restaurantId') restaurantId?: number,
  ) {
    return this.inventoryService.createRequisition(
      restaurantId ? Number(restaurantId) : undefined,
      req.user.id,
      dto,
    );
  }

  @Post('seed')
  @ApiOperation({ summary: 'Seed sample inventory items, initial stock, and recipes for demo' })
  seedSampleInventoryData(@Query('restaurantId') restaurantId?: number) {
    return this.inventoryService.seedSampleInventoryData(
      restaurantId ? Number(restaurantId) : undefined,
    );
  }

  @Get('prep-plans')
  @ApiOperation({ summary: 'List kitchen preparation plans for a restaurant' })
  listPrepPlans(@Query('restaurantId') restaurantId?: number) {
    return this.inventoryService.listPrepPlans(restaurantId ? Number(restaurantId) : undefined);
  }

  @Post('prep-plans')
  @HttpCode(201)
  @ApiOperation({ summary: 'Create a kitchen preparation plan' })
  createPrepPlan(
    @Body() dto: CreatePrepPlanDto,
    @Req() req: { user: AuthenticatedUser },
    @Query('restaurantId') restaurantId?: number,
  ) {
    return this.inventoryService.createPrepPlan(
      restaurantId ? Number(restaurantId) : undefined,
      req.user.id,
      dto,
      this.integrationService,
    );
  }

  @Get('prep-plans/availability')
  @ApiOperation({ summary: 'Check ingredient availability for a saved preparation plan' })
  async checkPrepPlanAvailability(
    @Query('restaurantId') restaurantId?: number,
    @Query('planId') planId?: number,
  ) {
    if (planId) {
      const plan = await this.inventoryService.getPrepPlan(Number(planId));
      const items = plan.items.map((i) => ({
        menuItemId: i.menuItemId,
        plannedQuantity: i.plannedQuantity,
      }));
      return this.inventoryService.checkPrepPlanAvailability(
        restaurantId ? Number(restaurantId) : undefined,
        items,
        this.integrationService,
        plan.totalDays,
      );
    }
    return {
      summary: { itemsChecked: 0, available: 0, insufficient: 0, noRecipe: 0 },
      items: [],
      ingredients: [],
    };
  }

  @Post('prep-plans/availability')
  @HttpCode(200)
  @ApiOperation({ summary: 'Check ingredient availability for a draft menu selection (pre-save)' })
  checkDraftPrepPlanAvailability(
    @Body() dto: { items: PrepPlanItemDto[]; days?: number },
    @Query('restaurantId') restaurantId?: number,
  ) {
    const items = (dto.items ?? []).map((i) => ({
      menuItemId: i.menuItemId,
      plannedQuantity: i.plannedQuantity ?? 1,
    }));
    return this.inventoryService.checkPrepPlanAvailability(
      restaurantId ? Number(restaurantId) : undefined,
      items,
      this.integrationService,
      dto.days ?? 1,
    );
  }

  @Get('prep-plans/auto-request-setting')
  @ApiOperation({ summary: 'Get the daily auto-requisition setting for a restaurant' })
  getPrepPlanInventorySetting(@Query('restaurantId') restaurantId?: number) {
    return this.inventoryService.getPrepPlanInventorySetting(
      restaurantId ? Number(restaurantId) : undefined,
    );
  }

  @Put('prep-plans/auto-request-setting')
  @ApiOperation({ summary: 'Create/update the daily auto-requisition setting' })
  updatePrepPlanInventorySetting(
    @Body() dto: UpdatePrepPlanInventorySettingDto,
    @Query('restaurantId') restaurantId?: number,
  ) {
    return this.inventoryService.updatePrepPlanInventorySetting(
      restaurantId ? Number(restaurantId) : undefined,
      dto,
    );
  }

  @Post('prep-plans/auto-request/run-now')
  @HttpCode(200)
  @ApiOperation({ summary: 'Manually run the daily kitchen shortfall check now' })
  runPrepPlanRequisitionCheck(@Query('restaurantId') restaurantId?: number) {
    return this.inventoryService.runPrepPlanRequisitionCheck(
      restaurantId ? Number(restaurantId) : undefined,
      this.integrationService,
      { manual: true },
    );
  }

  @Get('prep-plans/:id')
  @ApiOperation({ summary: 'Get a single kitchen preparation plan' })
  getPrepPlan(@Param('id', ParseIntPipe) id: number) {
    return this.inventoryService.getPrepPlan(id);
  }

  @Put('prep-plans/:id')
  @ApiOperation({ summary: 'Update a kitchen preparation plan' })
  updatePrepPlan(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePrepPlanDto,
    @Req() req: { user: AuthenticatedUser },
  ) {
    return this.inventoryService.updatePrepPlan(id, req.user.id, dto, this.integrationService);
  }

  @Patch('prep-plans/:id/status')
  @ApiOperation({ summary: 'Update preparation plan status' })
  updatePrepPlanStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { status: PrepPlanStatus },
    @Req() req: { user: AuthenticatedUser },
  ) {
    return this.inventoryService.updatePrepPlanStatus(
      id,
      body.status,
      req.user.id,
      this.integrationService,
    );
  }

  @Delete('prep-plans/:id')
  @ApiOperation({ summary: 'Delete a kitchen preparation plan' })
  deletePrepPlan(@Param('id', ParseIntPipe) id: number) {
    return this.inventoryService.deletePrepPlan(id);
  }

  @Post('kitchen/mirror')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mirror ERP kitchen stock + transfers into local restaurant_db tables' })
  mirrorKitchen(@Query('restaurantId') restaurantId?: number) {
    return this.inventoryService.mirrorKitchenFromErp(
      restaurantId ? Number(restaurantId) : undefined,
      this.integrationService,
    );
  }
}
