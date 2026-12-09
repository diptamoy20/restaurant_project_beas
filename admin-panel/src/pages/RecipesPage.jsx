import React, { useState, useMemo } from 'react';
import {
  useGetRecipesQuery,
  useGetIngredientCatalogQuery,
  useGetIngredientCategoriesQuery,
  useCreateOrUpdateRecipeMutation,
  useCreateIngredientMutation,
  useUpdateIngredientMutation,
  useDeleteIngredientMutation,
} from '../services/inventoryApi';
import { useGetAllRestaurantsQuery } from '../services/restaurantApi';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { Loader } from '../components/ui/Loader';
import { Modal } from '../components/ui/Modal';
import { SelectField } from '../components/ui/SelectField';
import { Table } from '../components/ui/Table';
import { TextField } from '../components/ui/TextField';
import { PermissionGate } from '../components/PermissionGate';

const COMMON_UNITS = ['KG', 'GM', 'L', 'ML', 'Piece', 'Packet', 'Bottle', 'Box'];

const EMPTY_INGREDIENT_ROW = { itemId: '', quantity: 1, unit: 'GM' };

const EMPTY_INGREDIENT = {
  sku: '',
  name: '',
  categoryId: '',
  unit: 'KG',
  minimumStock: 0,
  maximumStock: 100,
  reorderLevel: 10,
  isActive: true,
};

export function RecipesPage() {
  const [tab, setTab] = useState('recipes');
  const [restaurantSearch, setRestaurantSearch] = useState('');
  const [selectedRestaurantId, setSelectedRestaurantId] = useState('');

  const { data: restaurants = [], isLoading: restaurantsLoading } = useGetAllRestaurantsQuery();
  const selectedRestaurant = restaurants.find(
    (restaurant) => String(restaurant.id) === String(selectedRestaurantId),
  );

  const {
    data: recipes,
    isLoading: recipesLoading,
    error: recipesError,
  } = useGetRecipesQuery(selectedRestaurantId, { skip: !selectedRestaurantId });
  const { data: ingredientCatalog = [], isLoading: catalogLoading } = useGetIngredientCatalogQuery(
    selectedRestaurantId,
    { skip: !selectedRestaurantId },
  );
  const {
    data: ingredientCategories = [],
    isLoading: ingredientCategoriesLoading,
    error: ingredientCategoriesError,
  } = useGetIngredientCategoriesQuery();
  const [saveRecipe, { isLoading: isSavingRecipe }] = useCreateOrUpdateRecipeMutation();
  const [createIngredient, { isLoading: isCreatingIngredient }] = useCreateIngredientMutation();
  const [updateIngredient, { isLoading: isUpdatingIngredient }] = useUpdateIngredientMutation();
  const [deleteIngredient, { isLoading: isDeletingIngredient }] = useDeleteIngredientMutation();

  // ---- Recipes (BOM) editor ----
  const [recipeModalOpen, setRecipeModalOpen] = useState(false);
  const [editingMenuItem, setEditingMenuItem] = useState(null);
  const [recipeName, setRecipeName] = useState('');
  const [yieldQuantity, setYieldQuantity] = useState(1);
  const [recipeIngredients, setRecipeIngredients] = useState([EMPTY_INGREDIENT_ROW]);
  const [recipeError, setRecipeError] = useState('');

  const handleOpenRecipeEditor = (item) => {
    setEditingMenuItem(item);
    setRecipeName(item.recipeName || `${item.menuItemName} Recipe`);
    setYieldQuantity(item.yieldQuantity || 1);
    setRecipeIngredients(
      item.ingredients.length > 0
        ? item.ingredients.map((ing) => ({
            itemId: String(ing.itemId),
            quantity: ing.quantity,
            unit: ing.unit,
          }))
        : [EMPTY_INGREDIENT_ROW],
    );
    setRecipeError('');
    setRecipeModalOpen(true);
  };

  const handleAddIngredientRow = () => {
    setRecipeIngredients([...recipeIngredients, { ...EMPTY_INGREDIENT_ROW }]);
  };

  const handleRemoveIngredientRow = (index) => {
    const updated = [...recipeIngredients];
    updated.splice(index, 1);
    setRecipeIngredients(updated);
  };

  const handleIngredientChange = (index, field, value) => {
    const updated = [...recipeIngredients];
    updated[index][field] = value;

    if (field === 'itemId' && ingredientCatalog) {
      const match = ingredientCatalog.find((s) => String(s.itemId) === String(value));
      if (match) {
        updated[index].unit = match.unit;
      }
    }

    setRecipeIngredients(updated);
  };

  const handleSaveRecipe = async (e) => {
    e.preventDefault();
    const payloadIngredients = recipeIngredients
      .filter((i) => i.itemId)
      .map((i) => ({
        itemId: Number(i.itemId),
        quantity: Number(i.quantity),
        unit: i.unit,
      }));

    if (payloadIngredients.length === 0 || !selectedRestaurantId) return;

    setRecipeError('');
    try {
      await saveRecipe({
        restaurantId: Number(selectedRestaurantId),
        menuItemId: editingMenuItem.menuItemId,
        name: recipeName,
        yieldQuantity: Number(yieldQuantity),
        ingredients: payloadIngredients,
      }).unwrap();
      setRecipeModalOpen(false);
      setEditingMenuItem(null);
    } catch (err) {
      setRecipeError(err?.data?.message || 'Failed to save recipe (BOM).');
    }
  };

  // ---- Ingredient editor ----
  const [ingredientModalOpen, setIngredientModalOpen] = useState(false);
  const [editingIngredient, setEditingIngredient] = useState(null);
  const [ingredientForm, setIngredientForm] = useState(EMPTY_INGREDIENT);
  const [ingredientError, setIngredientError] = useState('');

  const openIngredientEditor = (ingredient = null) => {
    setEditingIngredient(ingredient);
    setIngredientError('');
    const category = ingredientCategories.find((item) => item.name === ingredient?.category);
    setIngredientForm(
      ingredient
        ? {
            sku: ingredient.sku || '',
            name: ingredient.name || '',
            categoryId: category ? String(category.id) : '',
            unit: ingredient.unit || 'KG',
            minimumStock: ingredient.minimumStock ?? 0,
            maximumStock: ingredient.maximumStock ?? 100,
            reorderLevel: ingredient.reorderLevel ?? 10,
            isActive: ingredient.isActive ?? true,
          }
        : EMPTY_INGREDIENT,
    );
    setIngredientModalOpen(true);
  };

  const setIngredientField = (field, value) => {
    setIngredientForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSaveIngredient = async (e) => {
    e.preventDefault();
    setIngredientError('');
    const payload = {
      sku: ingredientForm.sku.trim(),
      name: ingredientForm.name.trim(),
      categoryId: Number(ingredientForm.categoryId),
      unit: ingredientForm.unit,
      minimumStock: Number(ingredientForm.minimumStock) || 0,
      maximumStock: Number(ingredientForm.maximumStock) || 100,
      reorderLevel: Number(ingredientForm.reorderLevel) || 10,
      isActive: ingredientForm.isActive,
    };
    try {
      const restaurantId = Number(selectedRestaurantId);
      if (editingIngredient) {
        await updateIngredient({ id: editingIngredient.id, restaurantId, body: payload }).unwrap();
      } else {
        await createIngredient({ restaurantId, ...payload }).unwrap();
      }
      setIngredientModalOpen(false);
      setEditingIngredient(null);
    } catch (err) {
      setIngredientError(err?.data?.message || 'Failed to save ingredient.');
    }
  };

  const handleDeleteIngredient = async (ingredient) => {
    if (!window.confirm(`Delete ingredient "${ingredient.name}"?`)) return;
    try {
      await deleteIngredient({ id: ingredient.id, restaurantId: Number(selectedRestaurantId) }).unwrap();
    } catch (err) {
      window.alert(err?.data?.message || 'Failed to delete ingredient.');
    }
  };

  const filteredRestaurants = useMemo(
    () =>
      restaurants.filter((restaurant) =>
        restaurant.name.toLowerCase().includes(restaurantSearch.trim().toLowerCase()),
      ),
    [restaurants, restaurantSearch],
  );

  const handleRestaurantSelect = (restaurant) => {
    setSelectedRestaurantId(String(restaurant.id));
    setRestaurantSearch(restaurant.name);
  };

  const tabs = [
    { key: 'recipes', label: 'Recipes (BOM)' },
    { key: 'ingredients', label: 'Ingredients' },
  ];

  return (
    <div className="space-y-6">
      <Card
        className="min-h-[60vh]"
        eyebrow="Recipe Engineering"
        title="Recipes & Ingredients"
        actions={
          <div className="flex gap-2">
            {tabs.map((t) => (
              <button
                className={`rounded-2xl px-4 py-2 text-sm font-semibold transition ${
                  tab === t.key
                    ? 'bg-slate-950 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
                key={t.key}
                onClick={() => setTab(t.key)}
                type="button"
              >
                {t.label}
              </button>
            ))}
          </div>
        }
      >
        {tab === 'ingredients' ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">Master Ingredient Catalog</p>
                <p className="text-sm text-slate-500">
                  Define the raw materials available for recipe (BOM) configuration.
                </p>
              </div>
              <PermissionGate module="recipes" action="create">
                <Button onClick={() => openIngredientEditor()}>+ Add Ingredient</Button>
              </PermissionGate>
            </div>

            {catalogLoading ? (
              <Loader label="Loading ingredients..." />
            ) : ingredientCatalog.length === 0 ? (
              <EmptyState
                description="No ingredients yet. Add the first raw material to build recipe BOMs."
                title="No ingredients"
              />
            ) : (
              <Table
                columns={[
                  { key: 'name', header: 'Ingredient' },
                  { key: 'sku', header: 'SKU' },
                  {
                    key: 'category',
                    header: 'Category',
                    render: (row) => row.category || '-',
                  },
                  { key: 'unit', header: 'Unit' },
                  {
                    key: 'isActive',
                    header: 'Status',
                    render: (row) =>
                      row.isActive ? (
                        <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                          Inactive
                        </span>
                      ),
                  },
                  {
                    key: 'actions',
                    header: 'Actions',
                    render: (row) => (
                      <div className="flex gap-2">
                        <PermissionGate module="recipes" action="edit">
                          <Button
                            className="px-3 py-1.5 text-xs"
                            onClick={() => openIngredientEditor(row)}
                            variant="secondary"
                          >
                            Edit
                          </Button>
                        </PermissionGate>
                        <PermissionGate module="recipes" action="delete">
                          <Button
                            className="px-3 py-1.5 text-xs"
                            disabled={isDeletingIngredient}
                            onClick={() => handleDeleteIngredient(row)}
                            variant="danger"
                          >
                            Delete
                          </Button>
                        </PermissionGate>
                      </div>
                    ),
                  },
                ]}
                data={ingredientCatalog}
              />
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <p className="text-sm font-semibold text-slate-900">Recipe (Bill of Materials)</p>
              <p className="text-sm text-slate-500">
                Map a restaurant's menu items to ingredient requirements for kitchen preparation.
              </p>
            </div>

            <div>
              <TextField
                label="Search or select restaurant"
                list="recipes-restaurant-options"
                onChange={(event) => {
                  const value = event.target.value;
                  setRestaurantSearch(value);
                  const exactMatch = restaurants.find(
                    (restaurant) =>
                      restaurant.name.toLowerCase() === value.trim().toLowerCase(),
                  );
                  setSelectedRestaurantId(exactMatch ? String(exactMatch.id) : '');
                }}
                placeholder="Type restaurant name"
                required
                value={restaurantSearch}
              />
              <datalist id="recipes-restaurant-options">
                {filteredRestaurants.map((restaurant) => (
                  <option key={restaurant.id} value={restaurant.name} />
                ))}
              </datalist>

              {restaurantsLoading ? <Loader label="Loading restaurants..." /> : null}

              {!selectedRestaurantId && filteredRestaurants.length ? (
                <div className="mt-3 max-h-64 overflow-y-auto rounded-2xl border border-slate-200 bg-white">
                  {filteredRestaurants.slice(0, 8).map((restaurant) => (
                    <button
                      className="block w-full border-b border-slate-100 px-4 py-3 text-left text-sm last:border-b-0 hover:bg-slate-50"
                      key={restaurant.id}
                      onClick={() => handleRestaurantSelect(restaurant)}
                      type="button"
                    >
                      <span className="block font-medium text-slate-900">{restaurant.name}</span>
                      <span className="text-xs text-slate-500">
                        {restaurant.city || restaurant.address}
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            {selectedRestaurant ? (
              <div className="rounded-2xl bg-slate-50 px-4 py-3">
                <p className="font-semibold text-slate-900">{selectedRestaurant.name}</p>
                <p className="text-sm text-slate-500">{selectedRestaurant.address}</p>
              </div>
            ) : null}

            {recipesLoading ? <Loader label="Loading recipes..." /> : null}
            {recipesError ? <ErrorState message={recipesError?.data?.message || 'Failed to load recipes.'} /> : null}

            {!selectedRestaurantId ? (
              <EmptyState description="Search and select a restaurant to manage its recipes." title="Select a restaurant" />
            ) : null}

            {selectedRestaurantId && !recipesLoading && recipes && recipes.length === 0 ? (
              <EmptyState
                description="Configure a recipe (BOM) for each menu item so kitchen stock can be planned."
                title="No recipe BOM configured yet"
              />
            ) : null}

            {recipes && recipes.length ? (
              <Table
                columns={[
                  { key: 'menuItemName', header: 'Menu Item' },
                  { key: 'recipeName', header: 'Recipe Title' },
                  {
                    key: 'ingredients',
                    header: 'Ingredients',
                    render: (row) =>
                      row.hasRecipe ? `${row.ingredients.length} items` : '-',
                  },
                  {
                    key: 'hasRecipe',
                    header: 'Status',
                    render: (row) =>
                      row.hasRecipe ? (
                        <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                          BOM Configured
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                          No Recipe
                        </span>
                      ),
                  },
                  {
                    key: 'actions',
                    header: 'Actions',
                    render: (row) => (
                      <PermissionGate module="recipes" action="edit">
                        <Button
                          className="px-3 py-1.5 text-xs"
                          onClick={() => handleOpenRecipeEditor(row)}
                          variant="secondary"
                        >
                          {row.hasRecipe ? 'Edit Recipe (BOM)' : 'Configure BOM'}
                        </Button>
                      </PermissionGate>
                    ),
                  },
                ]}
                data={recipes}
              />
            ) : null}
          </div>
        )}
      </Card>

      <Modal
        onClose={() => setRecipeModalOpen(false)}
        open={recipeModalOpen}
        title={editingMenuItem ? `BOM: ${editingMenuItem.menuItemName}` : 'Configure Recipe (BOM)'}
        maxWidth="max-w-3xl"
      >
        <form className="space-y-4" onSubmit={handleSaveRecipe}>
          <div className="grid grid-cols-2 gap-4">
            <TextField
              label="Recipe Name / Version"
              onChange={(e) => setRecipeName(e.target.value)}
              required
              value={recipeName}
            />
            <TextField
              label="Yield Output Portions"
              min="1"
              onChange={(e) => setYieldQuantity(e.target.value)}
              required
              type="number"
              value={yieldQuantity}
            />
          </div>

          <div className="space-y-3 rounded-2xl bg-slate-50 p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-900">
                Ingredient Requirements (per portion)
              </p>
              <Button
                className="px-3 py-1.5 text-xs"
                onClick={handleAddIngredientRow}
                type="button"
                variant="secondary"
              >
                + Add Ingredient
              </Button>
            </div>
            {recipeIngredients.map((row, idx) => (
              <div className="grid grid-cols-[1.5fr_1fr_0.8fr_auto] items-end gap-3" key={idx}>
                <SelectField
                  label="Ingredient"
                  onChange={(e) => handleIngredientChange(idx, 'itemId', e.target.value)}
                  options={[
                    { value: '', label: 'Select ingredient...' },
                    ...ingredientCatalog.map((item) => ({
                      value: String(item.itemId),
                      label: item.sku ? `${item.name} (${item.sku})` : item.name,
                    })),
                  ]}
                  required
                  value={row.itemId}
                />
                <TextField
                  label="Quantity"
                  min="0.001"
                  onChange={(e) => handleIngredientChange(idx, 'quantity', e.target.value)}
                  required
                  step="0.001"
                  type="number"
                  value={row.quantity}
                />
                <SelectField
                  label="Unit"
                  onChange={(e) => handleIngredientChange(idx, 'unit', e.target.value)}
                  options={COMMON_UNITS.map((unit) => ({ value: unit, label: unit }))}
                  value={row.unit}
                />
                {recipeIngredients.length > 1 ? (
                  <Button
                    className="px-3 py-2.5 text-xs"
                    onClick={() => handleRemoveIngredientRow(idx)}
                    type="button"
                    variant="danger"
                  >
                    ✕
                  </Button>
                ) : null}
              </div>
            ))}
          </div>

          {recipeError ? <ErrorState message={recipeError} /> : null}

          <div className="flex justify-end gap-3">
            <Button onClick={() => setRecipeModalOpen(false)} type="button" variant="secondary">
              Cancel
            </Button>
            <Button disabled={isSavingRecipe} type="submit">
              {isSavingRecipe ? 'Saving Recipe...' : 'Save Recipe (BOM)'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        onClose={() => setIngredientModalOpen(false)}
        open={ingredientModalOpen}
        title={editingIngredient ? `Edit Ingredient: ${editingIngredient.name}` : 'Add New Ingredient'}
        maxWidth="max-w-2xl"
      >
        <form className="space-y-4" onSubmit={handleSaveIngredient}>
          <div className="grid grid-cols-2 gap-4">
            <TextField
              label="Ingredient Name"
              onChange={(e) => setIngredientField('name', e.target.value)}
              required
              value={ingredientForm.name}
            />
            <TextField
              label="SKU Code"
              onChange={(e) => setIngredientField('sku', e.target.value)}
              placeholder="ING-001"
              required
              value={ingredientForm.sku}
            />
            <SelectField
              disabled={
                ingredientCategoriesLoading ||
                Boolean(ingredientCategoriesError) ||
                ingredientCategories.length === 0
              }
              error={
                ingredientCategoriesError
                  ? 'Could not load categories from Inventory Management.'
                  : !ingredientCategoriesLoading && ingredientCategories.length === 0
                    ? 'No categories found in Inventory Management.'
                    : undefined
              }
              label="Category"
              onChange={(e) => setIngredientField('categoryId', e.target.value)}
              options={[
                { value: '', label: 'Select category...' },
                ...ingredientCategories.map((category) => ({
                  value: String(category.id),
                  label: category.name,
                })),
              ]}
              required
              value={ingredientForm.categoryId}
            />
            <SelectField
              label="Unit"
              onChange={(e) => setIngredientField('unit', e.target.value)}
              options={COMMON_UNITS.map((unit) => ({ value: unit, label: unit }))}
              value={ingredientForm.unit}
            />
            <TextField
              label="Minimum Stock"
              min="0"
              onChange={(e) => setIngredientField('minimumStock', e.target.value)}
              required
              type="number"
              value={ingredientForm.minimumStock}
            />
            <TextField
              label="Maximum Stock"
              min="0"
              onChange={(e) => setIngredientField('maximumStock', e.target.value)}
              required
              type="number"
              value={ingredientForm.maximumStock}
            />
            <TextField
              label="Reorder Level"
              min="0"
              onChange={(e) => setIngredientField('reorderLevel', e.target.value)}
              required
              type="number"
              value={ingredientForm.reorderLevel}
            />
            <label className="flex items-end gap-2 pb-3 text-sm font-medium text-slate-700">
              <input
                checked={ingredientForm.isActive}
                onChange={(e) => setIngredientField('isActive', e.target.checked)}
                type="checkbox"
              />
              Active
            </label>
          </div>

          {ingredientError ? <ErrorState message={ingredientError} /> : null}

          <div className="flex justify-end gap-3">
            <Button onClick={() => setIngredientModalOpen(false)} type="button" variant="secondary">
              Cancel
            </Button>
            <Button disabled={isCreatingIngredient || isUpdatingIngredient} type="submit">
              {isCreatingIngredient || isUpdatingIngredient ? 'Saving...' : 'Save Ingredient'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}