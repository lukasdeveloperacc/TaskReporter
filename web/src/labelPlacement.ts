type Rect = { x: number; y: number; width: number; height: number }

/** Reserve screen space in priority order. Speakers can move beside their anchor to fit both lines of dialogue. */
export function placeLabel(rect: Rect, reserved: Rect[], viewport: { width: number; height: number }, speaking: boolean) {
  const clamp = (x: number, end: number) => Math.max(0, Math.min(x, end))
  const x = clamp(rect.x, viewport.width - rect.width)
  const y = clamp(rect.y, viewport.height - rect.height)
  const candidates = [{ x, y }]
  if (speaking) {
    for (const other of reserved) {
      candidates.push(
        { x: other.x + other.width + 6, y }, { x: other.x - rect.width - 6, y },
        { x, y: other.y - rect.height - 6 }, { x, y: other.y + other.height + 6 },
      )
    }
    candidates.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))
  }
  for (const pos of candidates) {
    if (pos.x < 0 || pos.y < 0 || pos.x + rect.width > viewport.width || pos.y + rect.height > viewport.height) continue
    if (reserved.some((other) => pos.x < other.x + other.width + 4 && pos.x + rect.width + 4 > other.x
      && pos.y < other.y + other.height + 4 && pos.y + rect.height + 4 > other.y)) continue
    const placed = { ...rect, ...pos }
    reserved.push(placed)
    return placed
  }
}
