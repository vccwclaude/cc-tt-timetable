function resizeEventDates(events, members, edge, targetKey, getDateKeysBetween) {
  if (!members?.length || !["start", "end"].includes(edge)) return events;
  const validDate = key => /^\d{4}-\d{2}-\d{2}$/.test(key) &&
    Number.isFinite(Date.parse(key)) && new Date(key).toISOString().slice(0, 10) === key;
  const first = members[0], last = members[members.length - 1];
  if (!validDate(targetKey) || !validDate(first?.dateKey) || !validDate(last?.dateKey)) return events;
  const start = edge === "start" ? targetKey : first.dateKey;
  const end = edge === "end" ? targetKey : last.dateKey;
  if (start > end || (start === first.dateKey && end === last.dateKey)) return events;

  const original = events[first.dateKey]?.[first.evIdx];
  const oldKeys = getDateKeysBetween(first.dateKey, last.dateKey);
  if (!original || oldKeys.length !== members.length) return events;
  for (const [i, member] of members.entries()) {
    if (member?.dateKey !== oldKeys[i] || !Number.isInteger(member.evIdx)) return events;
    const item = events[member.dateKey]?.[member.evIdx];
    if (!item || item.label !== original.label || item.color !== original.color ||
        (item.time || "") !== (original.time || "") || item.rangeId !== original.rangeId) return events;
  }

  let id = original.rangeId;
  if (start !== end && !id) {
    const used = new Set(Object.values(events).flat().map(item => item?.rangeId));
    id = "range-" + first.dateKey + "-" + first.evIdx;
    while (used.has(id)) id += "-1";
  }
  const resize = ({rangeId, rangeStart, rangeEnd, seriesId, ...item}) => start === end ? item :
    {...item, rangeId:id, rangeStart:start, rangeEnd:end};
  const updated = {...events};
  for (const {dateKey, evIdx} of members) {
    const items = [...events[dateKey]];
    if (dateKey < start || dateKey > end) items.splice(evIdx, 1);
    else items[evIdx] = resize(items[evIdx]);
    if (items.length) updated[dateKey] = items;
    else delete updated[dateKey];
  }
  for (const key of getDateKeysBetween(start, end)) {
    if (key < first.dateKey || key > last.dateKey) {
      updated[key] = [...(events[key] || []), resize(original)];
    }
  }
  return updated;
}
