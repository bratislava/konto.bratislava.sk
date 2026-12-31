import { Prisma } from '../../generated/prisma/client'
import {
  BloomreachEventCommandData,
  BloomreachEventLogContext,
  BloomreachEventNameEnum,
} from '../bloomreach.types'

type EventCommandDataOf<EventType extends BloomreachEventNameEnum> = Extract<
  BloomreachEventCommandData,
  { event_type: EventType }
>

/**
 * The event properties that, together with `event_type`, make up an event's dedup key, by event
 * type. A new event type must be added here.
 */
const EVENT_DEDUP_PROPERTIES: {
  [EventType in BloomreachEventNameEnum]: (
    data: EventCommandDataOf<EventType>
  ) => Record<string, string>
} = {
  [BloomreachEventNameEnum.CONSENT]: (data) => ({ category: data.properties.category }),
  [BloomreachEventNameEnum.UNVERIFICATION]: () => ({}),
}

function eventDedupProperties(data: BloomreachEventCommandData): Record<string, string> {
  // TypeScript can't correlate `data` with the map entry for its `event_type`.
  const getProperties = EVENT_DEDUP_PROPERTIES[data.event_type] as (
    data: BloomreachEventCommandData
  ) => Record<string, string>
  return getProperties(data)
}

/** Parts identifying the dedup key of a `customers/events` command, in lock-key order. */
export function eventDedupKeyParts(data: BloomreachEventCommandData): string[] {
  return [data.event_type, ...Object.values(eventDedupProperties(data))]
}

/** `commandData` conditions matching outbox entries with the same dedup key as `data`. */
export function eventDedupWhere(
  data: BloomreachEventCommandData
): Prisma.BloomreachOutboxWhereInput[] {
  return [
    { commandData: { path: ['event_type'], equals: data.event_type } },
    ...Object.entries(eventDedupProperties(data)).map(([property, value]) => ({
      commandData: { path: ['properties', property], equals: value },
    })),
  ]
}

/** Identifies the event command and its dedup key in logs and errors. */
export function eventLogContext(
  externalId: string,
  data: BloomreachEventCommandData
): BloomreachEventLogContext {
  return { externalId, eventType: data.event_type, ...eventDedupProperties(data) }
}
