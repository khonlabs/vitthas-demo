import { expect, mock, test } from 'bun:test'
import { type ExportResult, ExportResultCode } from '@opentelemetry/core'
import type { ReadableSpan } from '@opentelemetry/sdk-trace'
import { ReportingExporter } from '../src/exporter'

/** A receiver that answers when the test says so */
function slowReceiver() {
  const waiting: ((result: ExportResult) => void)[] = []
  const send = mock((_: ReadableSpan[], done: (result: ExportResult) => void) => void waiting.push(done))
  const exporter = new ReportingExporter({ export: send, shutdown: async () => {} }, 'http://receiver')
  return { exporter, send, answer: (code: ExportResultCode) => waiting.shift()?.({ code }) }
}

test('waiting for traces to be sent includes those already on their way', async () => {
  const { exporter, answer } = slowReceiver()
  exporter.export([], () => {})
  let sent = false
  const flushed = exporter.forceFlush().then(() => {
    sent = true
  })
  await Bun.sleep(1)
  expect(sent).toBe(false)
  answer(ExportResultCode.SUCCESS)
  await flushed
})

test('an app that is about to end does not wait for a receiver that has failed, batch after batch', () => {
  const { exporter, send, answer } = slowReceiver()
  exporter.export([], () => {})
  answer(ExportResultCode.FAILED)
  exporter.close()
  const done = mock()
  exporter.export([], done)
  expect(done).toHaveBeenCalledWith({ code: ExportResultCode.FAILED })
  expect(send).toHaveBeenCalledTimes(1)
})
