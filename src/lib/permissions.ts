export interface AccessibleShopPermissionSubject {
  id: number
  role?: string | null
  permissions?: string[] | null
}

export interface PermissionSubject {
  role?: string | null
  is_master?: boolean | null
  permissions?: string[] | null
  active_shop_id?: number | null
  accessible_shops?: AccessibleShopPermissionSubject[] | null
}

export const MASTER_ONLY_PERMISSIONS = new Set<string>([
  'finance.view',
  'branches.manage',
  'referrals.manage',
])

export const MANAGER_PERMISSIONS = new Set<string>([
  'app.access',
  'orders.view',
  'orders.manage',
  'pdv.manage',
  'customers.manage',
  'tables.manage',
  'cash_register.manage',
  'catalog.manage',
  'marketing.manage',
  'reports.view',
  'settings.manage',
  'users.manage',
])

export function isMaster(user: PermissionSubject | null | undefined): boolean {
  if (!user) return false
  if (user.is_master === true) return true
  if (user.is_master === false) return false
  return user.role === 'owner' || user.role === 'master'
}

function findShopMembership(
  user: PermissionSubject | null | undefined,
  activeShopId?: number | null,
): AccessibleShopPermissionSubject | null {
  if (!user?.accessible_shops?.length) return null
  const targetId = activeShopId ?? user.active_shop_id
  if (targetId != null) {
    const exact = user.accessible_shops.find((s) => Number(s.id) === Number(targetId))
    if (exact) return exact
  }
  return user.accessible_shops[0] ?? null
}

export function getRoleForShop(
  user: PermissionSubject | null | undefined,
  activeShopId?: number | null,
): string | null {
  if (!user) return null
  if (isMaster(user)) return 'owner'
  const membership = findShopMembership(user, activeShopId)
  return membership?.role ?? user.role ?? null
}

export function isManager(
  user: PermissionSubject | null | undefined,
  activeShopId?: number | null,
): boolean {
  if (!user || isMaster(user)) return false
  return getRoleForShop(user, activeShopId) === 'manager'
}

// Espelha o User#can? da API considerando o papel na loja ativa:
// - Master (owner) pode tudo em qualquer loja do grupo;
// - Gerente pode toda a operação da sua loja, exceto cobrança/indicações/filiais;
// - Funcionário precisa da chave explícita na lista de permissões da loja ativa (nunca master-only).
export function hasPermission(
  user: PermissionSubject | null | undefined,
  permission: string,
  activeShopId?: number | null,
): boolean {
  if (!user) return false
  if (isMaster(user)) return true
  if (MASTER_ONLY_PERMISSIONS.has(permission)) return false

  const membership = findShopMembership(user, activeShopId)
  if (membership) {
    if (membership.role === 'manager') {
      return MANAGER_PERMISSIONS.has(permission)
    }
    return membership.permissions?.includes(permission) ?? false
  }

  if (user.role === 'manager') {
    return MANAGER_PERMISSIONS.has(permission)
  }

  return user.permissions?.includes(permission) ?? false
}
