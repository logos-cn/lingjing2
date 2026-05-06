/**
 * 实体指纹 (Entity Fingerprinting) 模块
 *
 * 使用 SimHash 算法为实体描述生成 64-bit 指纹，用于快速去重。
 * 两个实体指纹的汉明距离 < 8 视为近重复（near-duplicate）。
 */

/**
 * 64-bit SimHash 值（表示为 bigint）
 */
export type SimHash = bigint

/**
 * 汉明距离阈值，距离小于该值视为近重复
 */
const NEAR_DUPLICATE_HAMMING_THRESHOLD = 8

/**
 * 计算两个 SimHash 指纹之间的汉明距离（不同位的数量）
 * @param fp1 第一个指纹
 * @param fp2 第二个指纹
 * @returns 汉明距离 (0-64)
 */
export function hammingDistance(fp1: SimHash, fp2: SimHash): number {
  let xor = fp1 ^ fp2
  let count = 0

  // Brian Kernighan's algorithm for counting set bits
  while (xor !== 0n) {
    xor = xor & (xor - 1n)
    count += 1
  }

  return count
}

/**
 * 判断两个 SimHash 指纹是否属于近重复实体
 * @param fp1 第一个指纹
 * @param fp2 第二个指纹
 * @returns true 如果汉明距离 < 阈值，表示为近重复
 */
export function isNearDuplicate(fp1: SimHash, fp2: SimHash): boolean {
  return hammingDistance(fp1, fp2) < NEAR_DUPLICATE_HAMMING_THRESHOLD
}

/**
 * CJK 文本分词
 * 将文本切分为 bigram token 用于 SimHash 特征提取
 */
function tokenizeCJK(text: string): string[] {
  // 移除标点、空白，保留 CJK 字符和字母数字
  const cleaned = text.replace(/[\s\p{P}\p{S}]+/gu, '').trim()
  if (cleaned.length === 0) {
    return []
  }

  const tokens: string[] = []

  // Unigram tokens
  for (let i = 0; i < cleaned.length; i++) {
    tokens.push(cleaned[i])
  }

  // Bigram tokens (word-level features)
  for (let i = 0; i < cleaned.length - 1; i++) {
    tokens.push(cleaned.slice(i, i + 2))
  }

  // Trigram tokens for longer text
  if (cleaned.length >= 3) {
    for (let i = 0; i < cleaned.length - 2; i++) {
      tokens.push(cleaned.slice(i, i + 3))
    }
  }

  return tokens
}

/**
 * 将字符串 token 转换为 64-bit 哈希值
 * 使用 FNV-1a 64-bit 算法
 */
function fnv1a64(text: string): bigint {
  const FNV_OFFSET_BASIS = 0xcbf29ce484222325n
  const FNV_PRIME = 0x100000001b3n

  let hash = FNV_OFFSET_BASIS
  for (let i = 0; i < text.length; i++) {
    hash = hash ^ BigInt(text.charCodeAt(i))
    hash = (hash * FNV_PRIME) & 0xffffffffffffffffn // keep 64 bits
  }

  return hash
}

/**
 * 计算文本的 64-bit SimHash 指纹
 *
 * 算法步骤：
 * 1. 对文本进行 CJK 分词
 * 2. 对每个 token 计算 FNV-1a 64-bit 哈希
 * 3. 对每个 token 的哈希位进行加权累加（+1 或 -1）
 * 4. 最终指纹：正位取 1，负位取 0
 *
 * @param text 待计算指纹的文本
 * @returns 64-bit SimHash 值
 */
export function computeSimHash(text: string): SimHash {
  const tokens = tokenizeCJK(text)

  if (tokens.length === 0) {
    return 0n
  }

  // 初始化 64 位向量累加器
  const vector = new Int32Array(64).fill(0)

  for (const token of tokens) {
    const hash = fnv1a64(token)

    for (let bit = 0; bit < 64; bit++) {
      const bitValue = (hash >> BigInt(bit)) & 1n
      if (bitValue === 1n) {
        vector[bit] += 1
      } else {
        vector[bit] -= 1
      }
    }
  }

  // 生成最终指纹
  let fingerprint: bigint = 0n
  for (let bit = 0; bit < 64; bit++) {
    if (vector[bit] > 0) {
      fingerprint = fingerprint | (1n << BigInt(bit))
    }
  }

  return fingerprint
}

/**
 * 为实体描述生成组合指纹
 *
 * 对于不同类型实体，组合其关键字段的文本：
 * - character: name + description + personality
 * - worldEntry: name + category + content
 * - event: title + summary
 *
 * @param fields 多个文本字段的映射
 * @returns 64-bit SimHash 值
 */
export function computeEntityFingerprint(fields: Record<string, string>): SimHash {
  const text = Object.values(fields)
    .filter((v) => v && v.trim().length > 0)
    .join(' ')

  return computeSimHash(text)
}

/**
 * 在候选实体列表中查找所有近重复项
 *
 * @param fingerprints 候选实体的指纹数组
 * @param threshold 汉明距离阈值（默认 8）
 * @returns 近重复对的索引数组 [i, j][]
 */
export function findNearDuplicates(
  fingerprints: SimHash[],
  threshold: number = NEAR_DUPLICATE_HAMMING_THRESHOLD,
): Array<[number, number]> {
  const pairs: Array<[number, number]> = []

  for (let i = 0; i < fingerprints.length; i++) {
    for (let j = i + 1; j < fingerprints.length; j++) {
      if (hammingDistance(fingerprints[i], fingerprints[j]) < threshold) {
        pairs.push([i, j])
      }
    }
  }

  return pairs
}

/**
 * 去重候选实体列表
 *
 * 保留第一个出现的实体，移除其近重复项
 *
 * @param entities 实体列表（需要 name 字段）
 * @param getFields 从实体提取用于指纹计算的字段
 * @returns 去重后的实体列表
 */
export function deduplicateByFingerprint<T extends { name: string }>(
  entities: T[],
  getFields: (entity: T) => Record<string, string>,
): T[] {
  if (entities.length <= 1) {
    return entities
  }

  const fingerprints = entities.map((e) => computeEntityFingerprint(getFields(e)))
  const duplicatePairs = findNearDuplicates(fingerprints)
  const duplicateIndices = new Set<number>()

  for (const [_, j] of duplicatePairs) {
    duplicateIndices.add(j)
  }

  return entities.filter((_, index) => !duplicateIndices.has(index))
}
