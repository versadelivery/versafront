import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hasPermission, isManager, isMaster, getRoleForShop } from './permissions.ts'

test('the owner/master can do everything, even without a permissions list', () => {
  assert.equal(isMaster({ role: 'owner' }), true)
  assert.equal(isMaster({ role: 'employee', is_master: true }), true)
  assert.equal(hasPermission({ role: 'owner' }, 'catalog.manage'), true)
  assert.equal(hasPermission({ role: 'owner', permissions: [] }, 'finance.view'), true)
  assert.equal(hasPermission({ role: 'owner', permissions: [] }, 'branches.manage'), true)
})

test('a manager has full operational access on their shop but is blocked from master-only areas', () => {
  const manager = {
    role: 'manager',
    is_master: false,
    active_shop_id: 2,
    accessible_shops: [{ id: 2, role: 'manager', permissions: ['app.access', 'orders.view'] }],
  }
  assert.equal(isMaster(manager), false)
  assert.equal(isManager(manager, 2), true)
  assert.equal(hasPermission(manager, 'catalog.manage', 2), true)
  assert.equal(hasPermission(manager, 'users.manage', 2), true)
  assert.equal(hasPermission(manager, 'settings.manage', 2), true)
  assert.equal(hasPermission(manager, 'finance.view', 2), false)
  assert.equal(hasPermission(manager, 'branches.manage', 2), false)
  assert.equal(hasPermission(manager, 'referrals.manage', 2), false)
})

test('an employee needs the permission in the list for the active shop', () => {
  assert.equal(hasPermission({ role: 'employee', permissions: ['pdv.manage', 'catalog.manage'] }, 'catalog.manage'), true)
  assert.equal(hasPermission({ role: 'employee', permissions: ['pdv.manage'] }, 'catalog.manage'), false)

  const multiShopEmployee = {
    role: 'employee',
    is_master: false,
    active_shop_id: 1,
    accessible_shops: [
      { id: 1, role: 'employee', permissions: ['app.access', 'orders.view'] },
      { id: 2, role: 'employee', permissions: ['app.access', 'catalog.manage', 'finance.view'] },
    ],
  }
  assert.equal(getRoleForShop(multiShopEmployee, 1), 'employee')
  assert.equal(hasPermission(multiShopEmployee, 'catalog.manage', 1), false)
  assert.equal(hasPermission(multiShopEmployee, 'catalog.manage', 2), true)
  assert.equal(hasPermission(multiShopEmployee, 'finance.view', 2), false)
})

test('a stored user from before permissions existed gets no permission, so the quick create stays hidden', () => {
  assert.equal(hasPermission({ role: 'employee' }, 'catalog.manage'), false)
  assert.equal(hasPermission({ role: 'employee', permissions: undefined }, 'catalog.manage'), false)
})

test('no user means no permission', () => {
  assert.equal(isMaster(null), false)
  assert.equal(isManager(undefined), false)
  assert.equal(hasPermission(null, 'catalog.manage'), false)
  assert.equal(hasPermission(undefined, 'catalog.manage'), false)
})

test('does not match a permission by prefix', () => {
  assert.equal(hasPermission({ role: 'employee', permissions: ['catalog.manage.all'] }, 'catalog.manage'), false)
  assert.equal(hasPermission({ role: 'employee', permissions: ['catalog'] }, 'catalog.manage'), false)
})
