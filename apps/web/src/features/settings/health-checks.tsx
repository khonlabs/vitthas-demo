import { useStore } from '@tanstack/react-form'
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  DEFAULT_HEALTH_CHECK_PATHS,
  type HealthCheckRoute,
  type HealthCheckSettings,
  HealthCheckSettingsSchema,
} from '@vitthas/contracts'
import { toast } from 'sonner'
import { RouteName, ServiceTag } from '~/components/badges'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { List, Section } from '~/components/page'
import { SectionError, Stale } from '~/components/states'
import { Button } from '~/components/ui/button'
import { Skeleton } from '~/components/ui/skeleton'
import { useDebounced } from '~/hooks/use-debounced'
import { api } from '~/lib/api'
import { count, int } from '~/lib/format'
import { queries } from '~/lib/queries'

function useSaveSettings(project: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (settings: HealthCheckSettings) => api.saveHealthCheckSettings(project, settings),
    onSuccess: async () => {
      // Nearly every number follows this setting, also the ones other pages have loaded before
      await client.invalidateQueries()
      toast.success('Saved. Every page follows it now, also for past requests.')
    },
  })
}

/** Which paths are health checks, with the routes they match right now. */
export function HealthChecks({ project }: { project: string }) {
  const { data: saved } = useSuspenseQuery(queries.healthCheckSettings(project))
  const save = useSaveSettings(project)
  const form = useAppForm({
    defaultValues: saved,
    validationLogic: validateOnSubmit,
    validators: { onDynamic: HealthCheckSettingsSchema },
    onSubmit: ({ value, formApi }) => {
      const settings = HealthCheckSettingsSchema.parse(value)
      return save.mutateAsync(settings).then(
        () => formApi.reset(settings),
        () => {},
      )
    },
  })
  const settings = useStore(form.store, (state) => state.values)
  const unchanged = useStore(form.store, (state) => state.isDefaultValue)
  const preview = useQuery({
    ...queries.healthCheckPreview(project, HealthCheckSettingsSchema.safeParse(useDebounced(settings)).data),
    throwOnError: false,
  })
  return (
    <Section
      id="health-checks"
      className="scroll-mt-20"
      title="Health checks"
      note="Docker, load balancers and uptime monitors call these paths all day. Vitthas keeps those requests but doesn't count them, so the numbers only show what your users get. You still see when a health check fails."
    >
      <form.AppForm>
        <form.FormBody error={save.error} className="space-y-5">
          <form.AppField name="paths">
            {(field) => (
              <field.LinesField
                label="Paths that are health checks"
                hint="One path per line. * stands for any text, so */health also covers /api/health."
                spellCheck={false}
                autoCapitalize="off"
                className="max-h-96"
              />
            )}
          </form.AppField>
          <div aria-live="polite">
            {preview.isPending && <Skeleton className="h-16 rounded-xl" />}
            {preview.data && (
              <Stale active={preview.isPlaceholderData}>
                <Matches routes={preview.data} />
              </Stale>
            )}
            {preview.isError && <SectionError query={preview} />}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <form.SubmitButton disabled={unchanged} className="w-auto px-5">
              Save
            </form.SubmitButton>
            {!unchanged && (
              <Button variant="ghost" size="lg" onClick={() => form.reset()}>
                Reset
              </Button>
            )}
            {settings.paths.join() !== DEFAULT_HEALTH_CHECK_PATHS.join() && (
              <Button
                variant="ghost"
                size="lg"
                onClick={() => form.setFieldValue('paths', DEFAULT_HEALTH_CHECK_PATHS)}
              >
                Use the usual paths
              </Button>
            )}
          </div>
        </form.FormBody>
      </form.AppForm>
    </Section>
  )
}

function Matches({ routes }: { routes: HealthCheckRoute[] }) {
  if (routes.length === 0)
    return (
      <p className="text-muted-foreground">
        No route from the last 24 hours matches, so every request counts.
      </p>
    )
  return (
    <>
      <p className="mb-2">Leaves out {count(routes.length, 'route')} from the last 24 hours</p>
      <List>
        {routes.map((route) => (
          <li
            key={route.id}
            className="relative flex items-center gap-4 px-4 py-2.5 transition-colors hover:bg-muted"
          >
            <div className="min-w-0 flex-1">
              <Link to="/routes/$routeId" params={{ routeId: route.id }} className="row-link block truncate">
                <RouteName method={route.method} path={route.path} />
              </Link>
              <p className="text-[13px] text-muted-foreground">
                <ServiceTag service={route.service} />
              </p>
            </div>
            <p className="shrink-0 text-right text-[13px] tabular-nums">
              {count(route.count, 'request')}
              {route.failures > 0 && (
                <span className="block font-medium text-critical-ink">{int(route.failures)} failed</span>
              )}
            </p>
          </li>
        ))}
      </List>
    </>
  )
}
