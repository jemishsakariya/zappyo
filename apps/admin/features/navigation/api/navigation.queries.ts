import type {
  AdminNavigationMenu,
  NavigationLinkTargets,
  ReplaceNavigationItemsBody,
  UpdateNavigationMenuBody,
} from '@zappyo/validation';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import {
  createMenu,
  deleteMenu,
  listLinkTargets,
  listMenus,
  replaceItems,
  updateMenu,
  type NewNavigationMenuBody,
} from './navigation.api';

/** Cache keys of the menus (kyp/adminpanel/conventions.md section 1). */
export const navigationKeys = {
  all: ['navigation'] as const,
  menus: () => [...navigationKeys.all, 'menus'] as const,
  linkTargets: () => [...navigationKeys.all, 'link-targets'] as const,
};

export function useNavigationMenus(): UseQueryResult<AdminNavigationMenu[]> {
  return useQuery({
    queryKey: navigationKeys.menus(),
    queryFn: ({ signal }) => listMenus(signal),
  });
}

/** The choices of the item dialog: read when it opens, kept for a minute. */
export function useLinkTargets(): UseQueryResult<NavigationLinkTargets> {
  return useQuery({
    queryKey: navigationKeys.linkTargets(),
    queryFn: ({ signal }) => listLinkTargets(signal),
    staleTime: 60_000,
  });
}

/** The menu as the API answered it replaces the cached one; then the menus load again. */
async function remember(queryClient: QueryClient, menu: AdminNavigationMenu | null): Promise<void> {
  if (menu !== null) {
    queryClient.setQueryData<AdminNavigationMenu[]>(navigationKeys.menus(), (menus) =>
      menus?.map((item) => (item.id === menu.id ? menu : item)),
    );
  }
  await queryClient.invalidateQueries({ queryKey: navigationKeys.menus() });
}

export function useCreateMenu(): UseMutationResult<
  AdminNavigationMenu,
  Error,
  NewNavigationMenuBody
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => createMenu(body),
    onSuccess: () => remember(queryClient, null),
  });
}

export function useUpdateMenu(): UseMutationResult<
  AdminNavigationMenu,
  Error,
  { menuId: string; body: UpdateNavigationMenuBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ menuId, body }) => updateMenu(menuId, body),
    onSuccess: (menu) => remember(queryClient, menu),
  });
}

export function useDeleteMenu(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (menuId) => deleteMenu(menuId),
    onSettled: () => remember(queryClient, null),
  });
}

/** Saves a menu's whole item list; a refusal loads the menus again, so the list snaps back. */
export function useReplaceItems(): UseMutationResult<
  AdminNavigationMenu,
  Error,
  { menuId: string; body: ReplaceNavigationItemsBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ menuId, body }) => replaceItems(menuId, body),
    onSuccess: (menu) => remember(queryClient, menu),
    onError: () => remember(queryClient, null),
  });
}

/** Loads the menus again, past the cache: after a stale save. */
export function useReloadMenus(): () => Promise<void> {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: navigationKeys.menus() });
}
