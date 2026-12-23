import { z } from 'zod'

const id = z.string().cuid()

export const createOrganizationSchema = z.object({
  projectId: z.string().min(1),
  name: z.string().trim().min(1, 'Enter an organization name').max(100)
    .refine((name) => !/[\r\n]/.test(name), 'Keep the organization name on one line'),
})

export const inviteTeammateSchema = z.object({
  organizationId: id,
  email: z.string().trim().toLowerCase().max(320).email('Enter a valid email'),
})

export const revokeOrganizationInviteSchema = z.object({ organizationId: id, inviteId: id })

export const organizationInviteToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'This invitation is no longer valid')
