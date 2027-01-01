/** Request-image budget helpers compatible with DSH's IMAGE_OFFLOAD_REQUIRED contract. */

function base64Length(bytes) {
  return Math.ceil(bytes / 3) * 4
}

function* retainedImageBlocks(messages) {
  for (const message of messages ?? []) {
    if (!Array.isArray(message?.content)) continue
    for (const block of message.content) {
      if (block?.type === 'image' && block.offloaded !== true && block.attachment?.attachmentId) {
        yield block
      }
    }
  }
}

/** One reference per retained attachment, in first-occurrence order. */
export function uniqueRetainedImageRefs(messages) {
  const refs = new Map()
  for (const { attachment } of retainedImageBlocks(messages)) {
    if (!refs.has(attachment.attachmentId)) refs.set(attachment.attachmentId, attachment)
  }
  return [...refs.values()]
}

/**
 * DSH's deterministic offload-prefix calculation. The returned failure tells
 * the agent loop to offload the oldest N image occurrences and retry.
 */
export function requestImageBudgetFailure(messages, versions, budget, overflowMessage) {
  const lengths = []
  for (const block of retainedImageBlocks(messages)) {
    const version = versions.get(block.attachment.attachmentId)
    const bytes = Number(version?.bytes)
    if (!Number.isFinite(bytes)) continue
    lengths.push(budget.representation === 'base64' ? base64Length(bytes) : bytes)
  }
  const total = lengths.reduce((sum, bytes) => sum + bytes, 0)
  const countBudget = Number.isFinite(budget.maxImages) ? Math.max(0, Math.floor(budget.maxImages)) : undefined
  const byteBudget = Number.isFinite(budget.maxBytes) ? Math.max(0, Math.floor(budget.maxBytes)) : undefined
  const excessCount = countBudget === undefined ? 0 : Math.max(0, lengths.length - countBudget)
  const excessBytes = byteBudget === undefined ? 0 : Math.max(0, total - byteBudget)
  if (excessCount === 0 && excessBytes === 0) return undefined

  const countQuantum = Math.max(1, Math.floor(Number(budget.countQuantum) || 1))
  const byteQuantum = Math.max(1, Math.floor(Number(budget.byteQuantum) || 1))
  const removeCount = excessCount === 0 ? 0 : Math.ceil(excessCount / countQuantum) * countQuantum
  const removeBytes = excessBytes === 0 ? 0 : Math.ceil(excessBytes / byteQuantum) * byteQuantum
  let count = 0
  let removedBytes = 0
  for (const imageBytes of lengths) {
    const byteTargetMet = removeBytes === 0
      || (byteQuantum === 1 ? removedBytes >= removeBytes : removedBytes > removeBytes)
    if (count >= removeCount && byteTargetMet) break
    removedBytes += imageBytes
    count += 1
  }
  if (count === 0) return undefined
  return {
    code: 'IMAGE_OFFLOAD_REQUIRED',
    message: `${overflowMessage}; ${count} more oldest occurrence(s) must be offloaded.`,
    offloadImages: count,
  }
}
