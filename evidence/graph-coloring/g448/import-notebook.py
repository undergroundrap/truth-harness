import hashlib
import importlib.util
import itertools
import json
import pathlib
import re
import sys
from fractions import Fraction


NOTEBOOK_SHA256 = "133cadbae598ac3972d4efdf4580028e6eede70b557cf22cc26420ce48b94b2f"
BUILDER_SHA256 = "ebeb4ad7b4f57d0b455a690199642c7309f37f1ed68a9f92afa3b288b2bb525c"
DEGREE = 12
DENOMINATOR = 49


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def monomial(power=0, value=1):
    return {power % 84: Fraction(value)}


def add(left, right, sign=1):
    out = left.copy()
    for power, value in right.items():
        out[power] = out.get(power, 0) + sign * value
    return {power: value for power, value in out.items() if value}


def multiply(left, right):
    out = {}
    for i, a in left.items():
        for j, b in right.items():
            power = (i + j) % 84
            out[power] = out.get(power, 0) + a * b
    return {power: value for power, value in out.items() if value}


TOKEN = re.compile(r"\s*(\d+|[A-Za-z]+|[+\-*^()\[\]{},])")


class CoordinateParser:
    def __init__(self, text):
        self.tokens = list(TOKEN.finditer(text))
        end = 0
        for match in self.tokens:
            assert match.start() == end
            end = match.end()
        assert not text[end:].strip(), text[end:end + 40]
        self.cursor = 0

    def peek(self):
        return self.tokens[self.cursor][1] if self.cursor < len(self.tokens) else ""

    def take(self, expected=None):
        token = self.peek()
        assert token and (expected is None or token == expected), (token, expected)
        self.cursor += 1
        return token

    def integer(self):
        sign = 1
        if self.peek() == "-":
            self.take("-")
            sign = -1
        return sign * int(self.take())

    def rational(self):
        self.take("Rational")
        self.take("[")
        numerator = self.integer()
        self.take(",")
        denominator = self.integer()
        self.take("]")
        return Fraction(numerator, denominator)

    def trig(self, function):
        self.take("[")
        if self.peek() == "Rational":
            angle = self.rational()
        elif self.peek() == "Pi":
            angle = Fraction(1)
        else:
            angle = Fraction(self.integer())
        self.take("Pi")
        self.take("]")
        power = 42 * angle
        assert power.denominator == 1, power
        power = int(power)
        half = Fraction(1, 2)
        if function == "Cos":
            return add(monomial(power, half), monomial(-power, half))
        return add(monomial(power - 21, half), monomial(-power - 21, -half))

    def factor(self):
        if self.peek() == "Rational":
            return monomial(value=self.rational())
        token = self.take()
        if token == "(":
            result = self.expression()
            self.take(")")
            return result
        if token in {"Sin", "Cos"}:
            return self.trig(token)
        assert token.isdecimal(), token
        if self.peek() != "^":
            return monomial(value=int(token))
        self.take("^")
        assert token == "3" and self.rational() == Fraction(1, 2)
        return add(monomial(7), monomial(-7))

    def term(self):
        result = self.factor()
        while self.peek() and (self.peek()[0].isdecimal() or self.peek() in
                               {"*", "(", "Rational", "Sin", "Cos"}):
            if self.peek() == "*":
                self.take("*")
            result = multiply(result, self.factor())
        return result

    def expression(self):
        sign = self.take() if self.peek() in {"+", "-"} else "+"
        result = add({}, self.term(), -1 if sign == "-" else 1)
        while self.peek() in {"+", "-"}:
            sign = self.take()
            result = add(result, self.term(), -1 if sign == "-" else 1)
        return result

    def pairs(self):
        self.take("{")
        points = []
        while True:
            self.take("{")
            real = self.expression()
            self.take(",")
            imaginary = self.expression()
            self.take("}")
            points.append(add(real, multiply(monomial(21), imaginary)))
            if self.peek() != ",":
                break
            self.take(",")
        self.take("}")
        assert not self.peek()
        return points


def coordinate_block(text, label):
    title = f'Style["Pegg\\[Hyphen]Filho graph {label}"'
    begin = text.index("{", text.index("VertexCoordinates ->", text.index(title)))
    nesting = 0
    for i in range(begin, len(text)):
        if text[i] == "{":
            nesting += 1
        elif text[i] == "}":
            nesting -= 1
            if nesting == 0:
                return text[begin:i + 1]
    raise ValueError("Unterminated Notebook coordinate data")


def k21(point, phi):
    # Phi_84(T) = Phi_42(T^2), with T = exp(i*pi/42).
    values = [point.get(i, 0) for i in range(84)]
    for degree in range(83, 2 * DEGREE - 1, -1):
        c = values[degree]
        if c:
            for offset, coefficient in enumerate(phi):
                values[degree - 2 * DEGREE + 2 * offset] -= c * coefficient
    assert not any(values[1:2 * DEGREE:2]), values[:2 * DEGREE]
    numerator = [value * DENOMINATOR for value in values[:2 * DEGREE:2]]
    assert all(Fraction(value).denominator == 1 for value in numerator)
    return tuple(map(int, numerator))


def exact_edges(points, upstream):
    neighbors = []
    for i, j in itertools.combinations(range(len(points)), 2):
        difference = [a - b for a, b in zip(points[i], points[j], strict=True)]
        square = upstream.mul(difference, upstream.conj(difference))
        if square == [DENOMINATOR * DENOMINATOR, *([0] * (DEGREE - 1))]:
            neighbors.append((i, j))
    return neighbors


def main():
    assert __debug__
    notebook, builder, output = map(pathlib.Path, sys.argv[1:])
    raw = notebook.read_bytes()
    assert sha256(raw) == NOTEBOOK_SHA256
    assert sha256(builder.read_bytes()) == BUILDER_SHA256
    module = importlib.util.spec_from_file_location("author_geometry", builder)
    upstream = importlib.util.module_from_spec(module)
    module.loader.exec_module(upstream)

    text = raw.decode("utf8")
    receipt = {"notebookSha256": NOTEBOOK_SHA256, "graphBuilderSha256": BUILDER_SHA256, "cases": []}
    point_sets = []
    for label, edge_count in (("448A", 2190), ("448B", 2191)):
        block = coordinate_block(text, label)
        points = [k21(point, upstream.PHI) for point in CoordinateParser(block).pairs()]
        assert len(points) == len(set(points)) == 448
        edges = exact_edges(points, upstream)
        assert len(edges) == edge_count, (label, len(edges))
        point_sets.append(set(points))
        record = {"denominator": DENOMINATOR, "points": points, "edges": edges}
        data = (json.dumps(record, separators=(",", ":")) + "\n").encode("ascii")
        with (output / f"{label}.json").open("xb") as destination:
            destination.write(data)
        receipt["cases"].append({"label": label, "vertices": len(points), "edges": len(edges),
                                 "coordinateBlockSha256": sha256(block.encode("utf8")),
                                 "exactGraphSha256": sha256(data)})
    common = len(point_sets[0] & point_sets[1])
    assert common == 447, common
    receipt["sharedPoints"] = common
    left, right = point_sets
    receipt["exchangedPoints"] = [list(next(iter(left - right))), list(next(iter(right - left)))]
    print(json.dumps(receipt, indent=2))


if __name__ == "__main__":
    main()
