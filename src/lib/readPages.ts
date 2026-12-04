export async function readPages<T>(
  fetchPage: (start: number, end: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
) {
  const rows: T[] = []
  const size = 250
  for (let start = 0; ; start += size) {
    const { data, error } = await fetchPage(start, start + size - 1)
    if (error || !data) throw error ?? new Error('Unavailable')
    rows.push(...data)
    if (data.length < size) return rows
  }
}
