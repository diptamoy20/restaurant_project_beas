import { createSlice } from '@reduxjs/toolkit';

const THEME_KEY = 'admin-theme';

function getInitialTheme() {
  try {
    return localStorage.getItem(THEME_KEY) || 'light';
  } catch {
    return 'light';
  }
}

function applyTheme(theme) {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {}
  const html = document.documentElement;
  if (theme === 'dark') {
    html.classList.add('dark');
  } else {
    html.classList.remove('dark');
  }
}

const initialTheme = getInitialTheme();
applyTheme(initialTheme);

const uiSlice = createSlice({
  name: 'ui',
  initialState: {
    sidebarOpen: true,
    globalLoading: false,
    activeModal: null,
    theme: initialTheme,
  },
  reducers: {
    toggleSidebar: (state) => {
      state.sidebarOpen = !state.sidebarOpen;
    },
    closeSidebar: (state) => {
      state.sidebarOpen = false;
    },
    openSidebar: (state) => {
      state.sidebarOpen = true;
    },
    setGlobalLoading: (state, action) => {
      state.globalLoading = action.payload;
    },
    openModal: (state, action) => {
      state.activeModal = action.payload;
    },
    closeModal: (state) => {
      state.activeModal = null;
    },
    toggleTheme: (state) => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      applyTheme(state.theme);
    },
  },
});

export const {
  toggleSidebar,
  closeSidebar,
  openSidebar,
  setGlobalLoading,
  openModal,
  closeModal,
  toggleTheme,
} = uiSlice.actions;

export default uiSlice.reducer;

