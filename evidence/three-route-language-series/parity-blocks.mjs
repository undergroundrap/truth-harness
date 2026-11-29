export function cyclicParityBlocks(seed, cycles, bridges, language) {
  const width = seed.vertex_count;
  const edges = [];
  for (let block = 0; block < cycles; block++) {
    const offset = width * block;
    edges.push(...seed.edges.map(([u, v, cost, mask]) => {
      const lane = seed.sources.indexOf(u);
      return [u + offset, v + offset, cost, mask, lane >= 0 && seed.targets[lane] === v ? "a" : "b"];
    }));
    if (block + 1 < cycles) edges.push(...seed.targets.map((target, lane) =>
      [target + offset, offset + width + seed.sources[lane], bridges[lane], 1 << lane, "b"]));
  }
  return { schema_version: "truth-harness.three-route-language-spectrum.v0", vertex_count: width * cycles,
    sources: seed.sources, targets: seed.targets.map(target => width * (cycles - 1) + target),
    alphabet: language.alphabet, automata: language.automata, edges };
}
