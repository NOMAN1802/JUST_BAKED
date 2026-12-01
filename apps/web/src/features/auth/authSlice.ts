import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AuthUser, LoginResult } from '@jb/contracts';
import { refreshSession } from '@/services/session';

export type AuthStatus = 'unknown' | 'restoring' | 'authenticated' | 'anonymous';

export interface AuthState {
  status: AuthStatus;
  accessToken: string | null;
  user: AuthUser | null;
  /** Why the user was signed out, shown on the login page. */
  signedOutReason: string | null;
}

const initialState: AuthState = {
  status: 'unknown',
  accessToken: null,
  user: null,
  signedOutReason: null,
};

/** On page load, try to resume the session from the refresh cookie. Runs once. */
export const restoreSession = createAsyncThunk(
  'auth/restore',
  async () => {
    const r = await refreshSession();
    return r.ok ? r.data : null;
  },
  { condition: (_, { getState }) => (getState() as { auth: AuthState }).auth.status === 'unknown' },
);

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setSession: (state, { payload }: PayloadAction<LoginResult>) => {
      state.status = 'authenticated';
      state.accessToken = payload.accessToken;
      state.user = payload.user;
      state.signedOutReason = null;
    },
    clearSession: (state, { payload }: PayloadAction<{ reason?: string } | undefined>) => {
      state.status = 'anonymous';
      state.accessToken = null;
      state.user = null;
      state.signedOutReason = payload?.reason ?? null;
    },
  },
  extraReducers: (b) => {
    b.addCase(restoreSession.pending, (state) => {
      state.status = 'restoring';
    });
    b.addCase(restoreSession.fulfilled, (state, { payload }) => {
      if (payload) {
        state.status = 'authenticated';
        state.accessToken = payload.accessToken;
        state.user = payload.user;
      } else {
        state.status = 'anonymous';
      }
    });
    b.addCase(restoreSession.rejected, (state) => {
      state.status = 'anonymous';
    });
  },
});

export const { setSession, clearSession } = authSlice.actions;
export const authReducer = authSlice.reducer;
