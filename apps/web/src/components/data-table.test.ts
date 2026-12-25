import { expect, test } from 'bun:test'
import { sortingInUrl } from './data-table'

const changesOf = (search: { sort?: 'time' | 'duration'; order?: 'asc' }) => {
  const changes: unknown[] = []
  return { changes, ...sortingInUrl(search, 'time', (change) => changes.push(change)) }
}

test('without anything in the URL, a table starts in its usual order from high to low', () => {
  expect(changesOf({}).sorting).toEqual([{ id: 'time', desc: true }])
})

test('the usual order leaves the URL empty, and any other order is written to it', () => {
  const { changes, onSortingChange } = changesOf({ sort: 'duration', order: 'asc' })
  onSortingChange([{ id: 'time', desc: true }])
  onSortingChange([{ id: 'duration', desc: true }])
  onSortingChange((now) => now.map(({ id }) => ({ id, desc: false })))
  onSortingChange([])
  expect(changes).toEqual([
    { sort: undefined, order: undefined },
    { sort: 'duration', order: undefined },
    { sort: 'duration', order: 'asc' },
    { sort: undefined, order: undefined },
  ])
})
