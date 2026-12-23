import { test } from 'vitest'
import assert from 'node:assert/strict'
import { activeAdminHref } from '@/app/admin/_lib/active'
import { visibleAdminNav } from '@/app/admin/_lib/nav'
import { effectivePermissions, PERMISSION_GROUPS, type AuthzUser } from '@/lib/permissions'

test('activeAdminHref: the longest matching nav href wins; /admin only matches itself', () => {
  const hrefs = ['/admin', '/admin/campus', '/admin/campus/organizations', '/admin/tooling']
  assert.equal(activeAdminHref(hrefs, '/admin'), '/admin')
  assert.equal(activeAdminHref(hrefs, '/admin/campus'), '/admin/campus')
  assert.equal(activeAdminHref(hrefs, '/admin/campus/organizations/abc'), '/admin/campus/organizations')
  assert.equal(activeAdminHref(hrefs, '/admin/tooling/xyz'), '/admin/tooling')
  assert.equal(activeAdminHref(hrefs, '/admin/toolingfoo'), null)
  assert.equal(activeAdminHref(hrefs, '/admin/users'), null)
})

test('Projects navigation requires its dedicated view permission', () => {
  const projectLink = (user: AuthzUser) => visibleAdminNav(user)
    .flatMap((group) => group.items)
    .some((item) => item.href === '/admin/projects')

  assert.equal(projectLink({ isSuperAdmin: false, permissions: effectivePermissions([['projects.view']], []) }), true)
  assert.equal(projectLink({ isSuperAdmin: false, permissions: effectivePermissions([], ['projects.view']) }), true)
  assert.equal(projectLink({ isSuperAdmin: true, permissions: effectivePermissions([], []) }), true)
  assert.equal(projectLink({ isSuperAdmin: false, permissions: effectivePermissions([], ['grants.review', 'hackathons.manage']) }), false)
})

test('Projects only registers the view permission and ignores stale management grants', () => {
  assert.deepEqual(PERMISSION_GROUPS.find(({ group }) => group === 'projects')?.keys, ['projects.view'])
  assert.equal(effectivePermissions([['projects.manage']], ['projects.manage']).size, 0)
})
