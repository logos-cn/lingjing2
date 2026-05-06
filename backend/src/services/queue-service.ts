import { Queue, Worker } from 'bullmq'

import { appConfig } from '../config/env.js'
import { getRedis } from './redis-service.js'

interface ExtractionQueuePayload {
  jobId: string
}

const EXTRACTION_QUEUE_NAME = 'lingjing-extraction'

let queue: Queue | null = null
let processor:
  | ((payload: ExtractionQueuePayload) => Promise<void>)
  | null = null
let worker: Worker | null = null

export async function registerExtractionProcessor(handler: (payload: ExtractionQueuePayload) => Promise<void>) {
  processor = handler
  const redis = await getRedis()

  if (!redis || !appConfig.enableWorkers || worker) {
    return
  }

  worker = new Worker(
    EXTRACTION_QUEUE_NAME,
    async (job) => {
      if (!processor) {
        return
      }
      await processor(job.data)
    },
    {
      connection: redis.duplicate() as never,
    },
  )
}

export async function enqueueExtraction(payload: ExtractionQueuePayload) {
  const redis = await getRedis()

  if (!redis || !processor) {
    if (processor) {
      await processor(payload)
    }
    return
  }

  if (!queue) {
    queue = new Queue(EXTRACTION_QUEUE_NAME, {
      connection: redis.duplicate() as never,
    })
  }

  await queue.add('extraction-job', payload)
}

export async function closeQueues() {
  if (worker) {
    await worker.close()
    worker = null
  }

  if (queue) {
    await queue.close()
    queue = null
  }
}
