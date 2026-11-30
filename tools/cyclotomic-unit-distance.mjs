// Coordinates in Q[zeta], where zeta = exp(pi i / 21) and Phi_42(zeta) = 0.
const cyclotomic42 = [1n, 1n, 0n, -1n, -1n, 0n, 1n, 0n, -1n, -1n, 0n, 1n, 1n];
const degree = cyclotomic42.length - 1;

function reduce(poly) {
  const remainder = Array.from({ length: Math.max(degree, poly.length) }, (_, index) => poly[index] ?? 0n);
  for (let high = remainder.length - 1; high >= degree; high--) {
    const leading = remainder[high];
    if (leading === 0n) continue;
    for (let i = 0; i < degree; i++) remainder[high - degree + i] -= leading * cyclotomic42[i];
  }
  return remainder.slice(0, degree);
}

const conjugateBasis = Array.from({ length: degree }, (_, i) => {
  const power = (42 - i) % 42;
  return reduce(Array.from({ length: power + 1 }, (_, j) => j === power ? 1n : 0n));
});

function conjugate(point) {
  return Array.from({ length: degree }, (_, i) =>
    point.reduce((total, value, j) => total + value * conjugateBasis[j][i], 0n));
}

export const pointKey = point => point.join(",");
export const subtractPoints = (end, start) => end.map((value, i) => value - start[i]);

export function multiplyByZetaPower(point, power) {
  if (!Number.isSafeInteger(power) || power < 0 || power >= 42) {
    throw new RangeError("Expected a power in the interval 0 through 41");
  }
  return reduce(Array(power).fill(0n).concat(point));
}

function unitSquared(diff, conjugatedDiff, denominator) {
  const product = Array.from({ length: 2 * degree - 1 }, () => 0n);
  for (let i = 0; i < degree; i++) {
    if (diff[i] === 0n) continue;
    for (let j = 0; j < degree; j++) product[i + j] += diff[i] * conjugatedDiff[j];
  }
  const squared = reduce(product);
  return squared[0] === denominator * denominator && squared.slice(1).every(term => term === 0n);
}

export function parseK21(raw) {
  const [header, ...lines] = raw.trim().split(/\r?\n/u);
  const metadata = /^K21 42 12 ([1-9]\d*) (0|[1-9]\d*)$/u.exec(header);
  if (!metadata || Number(metadata[2]) !== lines.length) throw new Error("Invalid K21 dimensions");
  const denominator = BigInt(metadata[1]);
  const points = [];
  const witness = [];
  const keys = new Set();
  for (const line of lines) {
    const tokens = line.trim().split(/[\t ]+/u);
    if (tokens.length !== degree + 1 || tokens.some(token => !/^(?:0|-?[1-9]\d*)$/u.test(token))) {
      throw new Error("Expected twelve signed coefficients followed by a color");
    }
    const point = tokens.slice(0, degree).map(BigInt);
    const key = pointKey(point);
    if (keys.has(key)) throw new Error("Repeated geometric point");
    const color = Number(tokens.at(-1));
    if (!Number.isSafeInteger(color) || color < 0) throw new Error("Invalid geometric color");
    keys.add(key);
    points.push(point);
    witness.push(color);
  }
  return { denominator, points, witness };
}

export function unitDistanceGraph({ denominator, points }) {
  const mirrored = points.map(conjugate);
  const edges = [];
  for (let u = 0; u < points.length; u++) {
    for (let v = u + 1; v < points.length; v++) {
      if (unitSquared(subtractPoints(points[u], points[v]), subtractPoints(mirrored[u], mirrored[v]), denominator)) {
        edges.push([u, v]);
      }
    }
  }
  return { vertices: points.length, edges };
}

export function unitNeighbors({ denominator, points }, point) {
  const mirrored = conjugate(point);
  const neighbors = [];
  for (const [i, other] of points.entries()) {
    if (unitSquared(subtractPoints(point, other), subtractPoints(mirrored, conjugate(other)), denominator)) {
      neighbors.push(i);
    }
  }
  return neighbors;
}
