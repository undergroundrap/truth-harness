export function endpointReachability(transitions, source, target) {
  const forward = [new Set([source])];
  for (const [layer, arcs] of transitions.entries()) {
    const next = new Set();
    for (const [from, to] of arcs) {
      if (forward[layer].has(from)) next.add(to);
    }
    forward.push(next);
  }

  const backward = Array(transitions.length + 1);
  backward[transitions.length] = new Set([target]);
  for (let layer = transitions.length - 1; layer >= 0; layer--) {
    const previous = new Set();
    for (const [from, to] of transitions[layer]) {
      if (backward[layer + 1].has(to)) previous.add(from);
    }
    backward[layer] = previous;
  }
  return { forward, backward };
}
