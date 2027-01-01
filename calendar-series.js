function getSeriesMembers(events, dateKey, evIdx) {
  const clicked = events[dateKey]?.[evIdx];
  if (!clicked || clicked.rangeId) return [];
  const day = 86400000;
  const normalize = value => (value || "").trim().toLowerCase().replace(/\s+/g, " ");
  const time = value => normalize(value).replace(/\s/g, "").replace(/[–—]/g, "-")
    .replace(/(\d)\.(\d{2})/g, "$1:$2").replace(/:00(?=am|pm)/g, "").replace(/\b0(?=\d)/g, "");
  const label = normalize(clicked.label), when = time(clicked.time);
  const matches = item => item && !item.rangeId && (clicked.seriesId
    ? item.seriesId === clicked.seriesId
    : !item.seriesId && label && normalize(item.label) === label && time(item.time) === when);

  // Consecutive identical legacy entries are displayed as one multi-day event.
  const inBar = (date, item) => [-day, day].some(offset => {
    const neighbor = new Date(date + offset).toISOString().slice(0, 10);
    return events[neighbor]?.some(other => other && !other.rangeId && !other.seriesId &&
      other.label === item.label && (other.time || "") === (item.time || "") && other.color === item.color);
  });
  const members = [];
  const anchor = Date.parse(dateKey);
  for (const key of Object.keys(events).sort()) {
    const date = Date.parse(key);
    if (!Number.isFinite(date) || new Date(date).toISOString().slice(0, 10) !== key) continue;
    if (!clicked.seriesId && (date - anchor) % (7 * day) !== 0) continue;
    const items = events[key];
    if (!Array.isArray(items)) continue;
    const index = items.findIndex(matches);
    if (index < 0 || items.slice(index + 1).some(matches)) continue;
    if (!clicked.seriesId && inBar(date, items[index])) continue;
    members.push({dateKey:key, evIdx:index});
  }
  const position = members.findIndex(m => m.dateKey === dateKey && m.evIdx === evIdx);
  if (position < 0 || members.length < 2) return [];
  if (clicked.seriesId) return members;

  // Allow holiday breaks within a weekly run, but require a real weekly pair.
  const gap = i => Date.parse(members[i].dateKey) - Date.parse(members[i - 1].dateKey);
  let start = position, end = position;
  while (start > 0 && gap(start) <= 28 * day) start--;
  while (end + 1 < members.length && gap(end + 1) <= 28 * day) end++;
  for (let i = start + 1; i <= end; i++) {
    if (gap(i) === 7 * day) return members.slice(start, end + 1);
  }
  return [];
}

function moveCalendarEvents(events, members, sourceKey, targetKey, minKey, maxKey) {
  const valid = key => Number.isFinite(Date.parse(key)) && new Date(key).toISOString().slice(0, 10) === key;
  const within = key => valid(key) && minKey <= key && key <= maxKey;
  if (!Array.isArray(members) || !members.length || sourceKey === targetKey ||
      !valid(minKey) || !valid(maxKey) || !within(sourceKey) || !within(targetKey)) return events;
  const anchor = members.find(m => m?.dateKey === sourceKey);
  if (!anchor || new Set(members.map(m => m?.dateKey)).size !== members.length) return events;
  const offset = Date.parse(targetKey) - Date.parse(sourceKey);
  const group = members.length > 1;
  const series = group ? getSeriesMembers(events, sourceKey, anchor.evIdx) : [];
  const moves = [];
  for (const m of members) {
    if (!within(m?.dateKey) || !Number.isInteger(m.evIdx)) return events;
    const item = events[m.dateKey]?.[m.evIdx];
    if (!item || item.rangeId || (group && !series.some(s => s.dateKey === m.dateKey && s.evIdx === m.evIdx))) return events;
    const key = new Date(Date.parse(m.dateKey) + offset).toISOString().slice(0, 10);
    if (!within(key)) return events;
    moves.push({key, item});
  }

  let id = moves[0].item.seriesId;
  if (group && !id) {
    const used = new Set(Object.values(events).flat().map(item => item?.seriesId));
    id = "series-" + sourceKey + "-" + anchor.evIdx;
    while (used.has(id)) id += "-1";
  }
  // Remove all sources first, as a one-week shift can overlap other occurrences.
  const updated = {...events};
  for (const {dateKey, evIdx} of members) {
    const remaining = events[dateKey].filter((_, i) => i !== evIdx);
    if (remaining.length) updated[dateKey] = remaining;
    else delete updated[dateKey];
  }
  for (const {key, item} of moves) {
    const {seriesId, ...copy} = item;
    if (group) copy.seriesId = id;
    updated[key] = [...(updated[key] || []), copy];
  }
  return updated;
}
