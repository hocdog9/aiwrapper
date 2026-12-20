export function sortChatsByPinAndActivity<T extends { pinned?: boolean; updated_at: string }>(sessions: readonly T[]): T[] {
  return [...sessions].sort((left, right) => {
    const pinDifference = Number(right.pinned === true) - Number(left.pinned === true);
    if (pinDifference) return pinDifference;
    const leftTime = Date.parse(left.updated_at) || 0;
    const rightTime = Date.parse(right.updated_at) || 0;
    return rightTime - leftTime;
  });
}
