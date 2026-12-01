export function missingNoticeMarkers(
  source: string,
  markers: ReadonlyArray<string>,
): Array<string> {
  return markers.filter((marker) => !source.includes(marker));
}
