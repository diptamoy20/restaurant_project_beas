import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQueryWithAuth } from '../app/baseQuery';

export const kitchenApi = createApi({
  reducerPath: 'kitchenApi',
  baseQuery: baseQueryWithAuth,
  tagTypes: [
    'KitchenDashboard',
    'KitchenInventory',
    'KitchenTransfers',
    'ConsumptionHistory',
    'InventoryLedger',
    'PrepPlans',
  ],
  endpoints: (builder) => ({
    getInventoryDashboard: builder.query({
      query: (restaurantId) =>
        restaurantId ? `/inventory/dashboard?restaurantId=${restaurantId}` : '/inventory/dashboard',
      providesTags: ['KitchenDashboard'],
    }),

    getKitchenInventory: builder.query({
      query: (params) => {
        const queryParams = new URLSearchParams();
        if (params?.restaurantId) queryParams.append('restaurantId', params.restaurantId);
        if (params?.search) queryParams.append('search', params.search);
        if (params?.status) queryParams.append('status', params.status);
        const q = queryParams.toString();
        return `/inventory/kitchen${q ? `?${q}` : ''}`;
      },
      providesTags: ['KitchenInventory'],
    }),

    getKitchenTransfers: builder.query({
      query: (restaurantId) =>
        restaurantId ? `/inventory/transfers?restaurantId=${restaurantId}` : '/inventory/transfers',
      providesTags: ['KitchenTransfers'],
    }),

    createKitchenTransfer: builder.mutation({
      query: (body) => ({
        url: '/inventory/transfers',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['KitchenTransfers', 'KitchenDashboard'],
    }),

    approveKitchenTransfer: builder.mutation({
      query: (id) => ({
        url: `/inventory/transfers/${id}/approve`,
        method: 'POST',
      }),
      invalidatesTags: [
        'KitchenTransfers',
        'KitchenInventory',
        'KitchenDashboard',
        'InventoryLedger',
      ],
    }),

    getConsumptionHistory: builder.query({
      query: (restaurantId) =>
        restaurantId ? `/inventory/consumption?restaurantId=${restaurantId}` : '/inventory/consumption',
      providesTags: ['ConsumptionHistory'],
    }),

    getTransactionLedger: builder.query({
      query: (params) => {
        const queryParams = new URLSearchParams();
        if (params?.restaurantId) queryParams.append('restaurantId', params.restaurantId);
        if (params?.inventoryType) queryParams.append('inventoryType', params.inventoryType);
        const q = queryParams.toString();
        return `/inventory/ledger${q ? `?${q}` : ''}`;
      },
      providesTags: ['InventoryLedger'],
    }),

    getKitchenDisplayOrders: builder.query({
      query: (restaurantId) =>
        restaurantId ? `/inventory/kitchen-display?restaurantId=${restaurantId}` : '/inventory/kitchen-display',
      providesTags: ['KitchenDashboard'],
    }),

    getPrepPlans: builder.query({
      query: (restaurantId) =>
        restaurantId ? `/inventory/prep-plans?restaurantId=${restaurantId}` : '/inventory/prep-plans',
      providesTags: ['PrepPlans'],
    }),

    getPrepPlan: builder.query({
      query: (planId) => `/inventory/prep-plans/${planId}`,
      providesTags: (_result, _error, planId) => [{ type: 'PrepPlans', id: planId }],
    }),

    createPrepPlan: builder.mutation({
      query: ({ restaurantId, body }) => ({
        url: `/inventory/prep-plans${restaurantId ? `?restaurantId=${restaurantId}` : ''}`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['PrepPlans', 'KitchenTransfers'],
    }),

    updatePrepPlan: builder.mutation({
      query: ({ planId, body }) => ({
        url: `/inventory/prep-plans/${planId}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['PrepPlans', 'KitchenTransfers'],
    }),

    updatePrepPlanStatus: builder.mutation({
      query: ({ planId, status }) => ({
        url: `/inventory/prep-plans/${planId}/status`,
        method: 'PATCH',
        body: { status },
      }),
      invalidatesTags: ['PrepPlans', 'KitchenTransfers'],
    }),

    deletePrepPlan: builder.mutation({
      query: (planId) => ({
        url: `/inventory/prep-plans/${planId}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['PrepPlans'],
    }),

    checkPrepPlanAvailability: builder.mutation({
      query: ({ restaurantId, items, days }) => ({
        url: `/inventory/prep-plans/availability${restaurantId ? `?restaurantId=${restaurantId}` : ''}`,
        method: 'POST',
        body: { items, days },
      }),
    }),

    getPrepPlanInventorySetting: builder.query({
      query: (restaurantId) =>
        restaurantId
          ? `/inventory/prep-plans/auto-request-setting?restaurantId=${restaurantId}`
          : '/inventory/prep-plans/auto-request-setting',
      providesTags: ['PrepPlans'],
    }),

    updatePrepPlanInventorySetting: builder.mutation({
      query: ({ restaurantId, body }) => ({
        url: `/inventory/prep-plans/auto-request-setting${
          restaurantId ? `?restaurantId=${restaurantId}` : ''
        }`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['PrepPlans'],
    }),

    runPrepPlanAutoRequestCheck: builder.mutation({
      query: (restaurantId) => ({
        url: `/inventory/prep-plans/auto-request/run-now${
          restaurantId ? `?restaurantId=${restaurantId}` : ''
        }`,
        method: 'POST',
      }),
      invalidatesTags: ['PrepPlans'],
    }),
  }),
});

export const {
  useGetInventoryDashboardQuery,
  useGetKitchenInventoryQuery,
  useGetKitchenTransfersQuery,
  useCreateKitchenTransferMutation,
  useApproveKitchenTransferMutation,
  useGetConsumptionHistoryQuery,
  useGetTransactionLedgerQuery,
  useGetKitchenDisplayOrdersQuery,
  useGetPrepPlansQuery,
  useGetPrepPlanQuery,
  useCreatePrepPlanMutation,
  useUpdatePrepPlanMutation,
  useUpdatePrepPlanStatusMutation,
  useDeletePrepPlanMutation,
  useCheckPrepPlanAvailabilityMutation,
  useGetPrepPlanInventorySettingQuery,
  useUpdatePrepPlanInventorySettingMutation,
  useRunPrepPlanAutoRequestCheckMutation,
} = kitchenApi;
