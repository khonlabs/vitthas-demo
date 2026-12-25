import { useStore } from '@tanstack/react-form'
import { useQuery } from '@tanstack/react-query'
import {
  ALERT_WINDOWS,
  type AlertChannel,
  type AlertCondition,
  AlertConditionSchema,
  AlertInputSchema,
  type AlertMetric,
  AlertMetricSchema,
  type AlertRule,
  AlertTargetSchema,
} from '@vitthas/contracts'
import { ALERT_METRIC_LABELS } from '@vitthas/core/alert'
import { type ReactNode, useId } from 'react'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { TextLink } from '~/components/page'
import { RouteSelect } from '~/components/route-select'
import { Segmented } from '~/components/segmented'
import { SendTest } from '~/components/send-test'
import { Stale } from '~/components/states'
import { Button } from '~/components/ui/button'
import { Field, FieldLabel, FieldTitle } from '~/components/ui/field'
import { SheetFooter } from '~/components/ui/sheet'
import { useDebounced } from '~/hooks/use-debounced'
import { api } from '~/lib/api'
import { minutes } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useProject, useScope } from '~/lib/scope'
import { useCurrentUser } from '~/lib/session'
import { RuleChart } from './rule-chart'
import { useSaveAlert } from './use-alert-mutations'

/** The limit field for each metric. */
const THRESHOLDS: Record<AlertMetric, { label: string; unit: string; suggested: number }> = {
  p95: { label: 'Slower than', unit: 'ms', suggested: 300 },
  errorRate: { label: 'Failing more than', unit: '%', suggested: 5 },
  newError: { label: 'At least', unit: 'errors', suggested: 1 },
}

const TARGETS: Record<AlertChannel, { label: string; type: string; placeholder: string; hint?: string }> = {
  webhook: {
    label: 'Webhook URL',
    type: 'url',
    placeholder: 'https://example.com/hook',
    hint: 'Paste a Slack, Discord or Google Chat URL. Other services receive JSON.',
  },
  email: { label: 'Send to', type: 'email', placeholder: 'dev@example.com' },
}

const INITIAL: AlertCondition & { name: string; channel: AlertChannel; target: string } = {
  name: '',
  metric: 'p95',
  routeId: null,
  threshold: THRESHOLDS.p95.suggested,
  windowMinutes: 15,
  channel: 'webhook',
  target: '',
}

const valuesOf = ({ name, metric, routeId, threshold, windowMinutes, channel, target }: AlertRule) => ({
  name,
  metric,
  routeId,
  threshold,
  windowMinutes,
  channel,
  target,
})

/** The form for a new rule, or for an existing one when `rule` is given. */
export function RuleForm({ rule, onDone }: { rule?: AlertRule; onDone: () => void }) {
  const routeSelect = useId()
  const { project } = useScope()
  const { routes } = useProject()
  const save = useSaveAlert(rule?.id, onDone)
  const channels = useQuery({ ...queries.alertChannels(project), throwOnError: false })
  const form = useAppForm({
    defaultValues: rule ? valuesOf(rule) : INITIAL,
    validationLogic: validateOnSubmit,
    validators: { onDynamic: AlertInputSchema },
    onSubmit: ({ value }) => save.mutateAsync(value).catch(() => {}),
  })
  const values = useStore(form.store, (state) => state.values)
  const threshold = THRESHOLDS[values.metric]
  const target = AlertTargetSchema.safeParse(values).data
  const emailMissing = values.channel === 'email' && channels.data?.email === false
  return (
    <form.AppForm>
      <form.FormBody className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-5 overflow-y-auto px-5 pb-5">
          <Preview values={values} />
          <form.AppField name="name">
            {(field) => (
              <field.TextField label="Rule name" autoComplete="off" placeholder="Slow product page" />
            )}
          </form.AppField>
          <form.AppField
            name="metric"
            listeners={{
              onChange: ({ value }) => form.setFieldValue('threshold', THRESHOLDS[value].suggested),
            }}
          >
            {(field) => (
              <Choice label="Watch">
                <Segmented
                  label="What to watch"
                  value={field.state.value}
                  onChange={field.handleChange}
                  options={AlertMetricSchema.options.map((value) => ({
                    value,
                    label: ALERT_METRIC_LABELS[value],
                  }))}
                />
              </Choice>
            )}
          </form.AppField>
          <form.AppField name="routeId">
            {(field) => (
              <Field className="gap-1.5">
                <FieldLabel htmlFor={routeSelect}>Route</FieldLabel>
                <RouteSelect
                  id={routeSelect}
                  routes={routes}
                  className="w-full"
                  value={field.state.value}
                  onChange={field.handleChange}
                />
              </Field>
            )}
          </form.AppField>
          <div className="grid gap-5 sm:grid-cols-2">
            <form.AppField name="threshold">
              {(field) => <field.NumberField label={threshold.label} unit={threshold.unit} min={0} />}
            </form.AppField>
            <form.AppField name="windowMinutes">
              {(field) => (
                <Choice label="Over">
                  <Segmented
                    label="Window length"
                    value={String(field.state.value)}
                    onChange={(value) => field.handleChange(ALERT_WINDOWS.find((m) => String(m) === value)!)}
                    options={ALERT_WINDOWS.map((m) => ({ value: String(m), label: minutes(m) }))}
                    className="h-10 [&_button]:h-9 [&_button]:px-1!"
                  />
                </Choice>
              )}
            </form.AppField>
          </div>
          <form.AppField
            name="channel"
            listeners={{ onChange: () => form.setFieldValue('target', '', { dontUpdateMeta: true }) }}
          >
            {(field) => (
              <Choice label="Send by">
                <Segmented
                  label="Channel"
                  value={field.state.value}
                  onChange={field.handleChange}
                  options={[
                    { value: 'webhook', label: 'Webhook' },
                    { value: 'email', label: 'Email' },
                  ]}
                />
              </Choice>
            )}
          </form.AppField>
          {emailMissing ? (
            <EmailMissing />
          ) : (
            <>
              <form.AppField name="target">
                {(field) => <field.TextField {...TARGETS[values.channel]} autoComplete="off" />}
              </form.AppField>
              <SendTest
                key={values.target}
                send={target && (() => api.testAlert(project, target))}
                sent="Sent. Check that it arrived."
              />
            </>
          )}
        </div>
        <SheetFooter className="flex-row justify-end border-t px-5">
          <Button type="button" variant="ghost" size="lg" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" size="lg" focusableWhenDisabled disabled={save.isPending || emailMissing}>
            {rule ? 'Save' : 'Create rule'}
          </Button>
        </SheetFooter>
      </form.FormBody>
    </form.AppForm>
  )
}

/** Runs the rule on real past data while it is being edited, so people see how often it would alert before saving. */
function Preview({ values }: { values: AlertCondition }) {
  const { project } = useScope()
  const condition = AlertConditionSchema.safeParse(useDebounced(values)).data
  const { data, error, isPlaceholderData } = useQuery({
    ...queries.alertPreview(project, condition),
    throwOnError: false,
  })
  const times = data?.incidents.length ?? 0
  return (
    <div className="rounded-xl bg-muted p-4 [--card:var(--muted)]">
      <p aria-live="polite" className="font-semibold">
        {!condition
          ? 'Enter a limit to see how it would have done'
          : error
            ? "Can't check past data right now, but you can still save the rule"
            : !data
              ? 'Checking the last 24 hours'
              : times
                ? `This rule would have alerted ${times === 1 ? 'once' : `${times} times`} in the last 24 hours`
                : 'This rule would not have alerted in the last 24 hours'}
      </p>
      <div className="mt-2 h-[116px]">
        {condition && data && (
          <Stale active={isPlaceholderData}>
            <RuleChart rule={data.condition} series={data.series} />
          </Stale>
        )}
      </div>
    </div>
  )
}

function EmailMissing() {
  const { isAdmin } = useCurrentUser()
  return (
    <p className="rounded-lg bg-muted px-4 py-3 text-sm">
      Vitthas can't send email yet.{' '}
      {isAdmin ? (
        <TextLink to="/settings/email">Set up email</TextLink>
      ) : (
        'Ask your admin to set up email first.'
      )}
    </p>
  )
}

/** A field picked with buttons. The group's name is already in Segmented. */
function Choice({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Field className="gap-1.5">
      <FieldTitle aria-hidden>{label}</FieldTitle>
      {children}
    </Field>
  )
}
