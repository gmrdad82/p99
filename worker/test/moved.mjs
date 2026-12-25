export function moved(cards, lanes, body, orders = {}) {
  const word = body.to ?? body.lane;
  const lane = lanes.find((l) => l.word === word);
  const keys = body.keys ?? [body.key];
  for (const key of keys) {
    const card = cards.find((c) => c.key === key);
    if (!card || !lane) continue;
    card.status = lane.word;
    card.label = lane.label;
    if (orders[key] != null) card.order = orders[key];
    if (lane.closes) card.done_at ??= new Date().toISOString();
  }
}
