import {
  CreatedOrganizationSchema,
  CreatedProjectSchema,
  CreatedSampleSchema,
  CreateProjectInputSchema,
  InvitationSchema,
  InviteInputSchema,
  MemberSchema,
  OrganizationInputSchema,
  OrganizationSchema,
  ProjectSummarySchema,
  SAMPLE_PROJECT,
  ScopeQuerySchema,
  UpdateMemberInputSchema,
} from '@vitthas/contracts'
import { createOrganization, createProject, recreateSampleProject, schema } from '@vitthas/postgres'
import { eq } from 'drizzle-orm'
import { Elysia } from 'elysia'
import { z } from 'zod'
import type { Context } from '../context'
import { OwnerOnlyError } from '../errors'
import { guards } from '../guards'
import { invite, listInvitations, revokeInvitation } from '../queries/invitations'
import { listMembers, listOrganizations, removeMember, setMemberRole } from '../queries/organizations'
import { summariesOfProjects } from '../queries/summaries'
import { toApiKey } from './connection'

const { organization } = schema

const MemberParamsSchema = z.object({ organization: z.string(), member: z.uuid() })
const InvitationParamsSchema = z.object({ organization: z.string(), invitation: z.uuid() })

/** Organizations, members, invitations and what is created under an organization. */
export const organizations = (context: Context) => {
  const { postgres } = context
  return new Elysia({ name: 'organizations', prefix: '/organizations' })
    .use(guards(context))
    .get('/', { user: true, response: z.array(OrganizationSchema) }, ({ user }) =>
      listOrganizations(postgres, user.id),
    )
    .post(
      '/',
      { user: true, body: OrganizationInputSchema, response: CreatedOrganizationSchema },
      async ({ body, user }) => {
        const { id } = await createOrganization(postgres, { name: body.name, ownerId: user.id })
        return { id }
      },
    )
    .patch(
      '/:organization',
      { organization: 'owner', body: OrganizationInputSchema },
      async ({ organizationId, body, status }) => {
        await postgres.update(organization).set(body).where(eq(organization.id, organizationId))
        return status(204)
      },
    )
    .delete('/:organization', { organization: 'owner' }, async ({ organizationId, status }) => {
      await postgres.delete(organization).where(eq(organization.id, organizationId))
      return status(204)
    })

    .get(
      '/:organization/members',
      { organization: 'member', response: z.array(MemberSchema) },
      ({ organizationId }) => listMembers(postgres, organizationId),
    )
    .patch(
      '/:organization/members/:member',
      { organization: 'owner', params: MemberParamsSchema, body: UpdateMemberInputSchema },
      async ({ organizationId, params, body, status }) => {
        await setMemberRole(postgres, { organizationId, userId: params.member }, body.role)
        return status(204)
      },
    )
    .delete(
      '/:organization/members/:member',
      { organization: 'member', params: MemberParamsSchema },
      async ({ organizationId, role, user, params, status }) => {
        // Everyone can leave, but only owners can remove others
        if (role !== 'owner' && params.member !== user.id) throw new OwnerOnlyError()
        await removeMember(postgres, { organizationId, userId: params.member })
        return status(204)
      },
    )

    .get(
      '/:organization/invitations',
      { organization: 'owner', response: z.array(InvitationSchema) },
      ({ organizationId }) => listInvitations(context, organizationId),
    )
    .post(
      '/:organization/invitations',
      { organization: 'owner', body: InviteInputSchema, response: InvitationSchema },
      ({ organizationId, body, user }) => invite(context, { ...body, organizationId, createdBy: user.id }),
    )
    .delete(
      '/:organization/invitations/:invitation',
      { organization: 'owner', params: InvitationParamsSchema },
      async ({ organizationId, params, status }) => {
        await revokeInvitation(postgres, organizationId, params.invitation)
        return status(204)
      },
    )

    .post(
      '/:organization/projects',
      { organization: 'member', body: CreateProjectInputSchema, response: CreatedProjectSchema },
      async ({ organizationId, body, user }) => {
        const { project, apiKey } = await createProject(postgres, {
          organizationId,
          name: body.name,
          createdBy: user.id,
        })
        return {
          slug: project.slug,
          name: project.name,
          apiKey: { ...toApiKey(apiKey), secret: apiKey.secret },
        }
      },
    )
    .post(
      '/:organization/sample-project',
      { organization: 'member', response: CreatedSampleSchema },
      async ({ organizationId }) => {
        const { project } = await recreateSampleProject(postgres, {
          organizationId,
          name: SAMPLE_PROJECT,
          sample: 'preparing',
        })
        return { slug: project.slug }
      },
    )
    .get(
      '/:organization/summaries',
      {
        organization: 'member',
        query: ScopeQuerySchema.pick({ range: true }),
        response: z.array(ProjectSummarySchema),
      },
      ({ organizationId, query }) => summariesOfProjects(context, organizationId, query.range),
    )
}
