import Init

namespace HumMajorityElf

structure Object where
  size : Nat
  read : Nat → Nat

structure Span where
  start : Nat
  size : Nat

structure Section where
  name : Nat
  kind : Nat
  flags : Nat
  span : Span
  link : Nat
  target : Nat
  entrySize : Nat

def changeByte (object : Object) (offset replacement : Nat) : Object :=
  ⟨object.size, fun i => if i = offset then replacement else object.read i⟩

def littleEndian (object : Object) (offset size : Nat) : Nat :=
  (List.range size).foldl (fun result i => result + object.read (offset + i) * 256 ^ i) 0

def readSection (object : Object) (offset : Nat) : Section :=
  ⟨littleEndian object offset 4, littleEndian object (offset + 4) 4, littleEndian object (offset + 8) 8,
   ⟨littleEndian object (offset + 24) 8, littleEndian object (offset + 32) 8⟩,
   littleEndian object (offset + 40) 4, littleEndian object (offset + 44) 4,
   littleEndian object (offset + 56) 8⟩

def within (object : Object) (span : Span) : Bool :=
  decide (span.start + span.size ≤ object.size)

def spanBytes (object : Object) (span : Span) : List Nat :=
  (List.range span.size).map (fun i => object.read (span.start + i))

def stringAt (object : Object) (strings : Span) (index : Nat) (name : List Nat) : Bool :=
  decide (index + name.length ≤ strings.size) &&
    spanBytes object ⟨strings.start + index, name.length⟩ == name

-- These exact ASCII names include their NUL terminators.
def textName : List Nat :=
  [46, 116, 101, 120, 116, 46, 104, 117, 109, 95, 109, 97, 106, 111, 114, 105, 116, 121, 0]

def symbolName : List Nat := [104, 117, 109, 95, 109, 97, 106, 111, 114, 105, 116, 121, 0]

def uniqueMatch (indices : List Nat) (accept : Nat → Bool) : Option Nat :=
  match indices.filter accept with
  | [one] => some one
  | _ => none

-- Read one whole-section, externally visible x86-64 ELF64 function.
-- Both the section record and the symbol must identify precisely its body.
def extractMajority (object : Object) : Option (List Nat) := do
  guard (decide (64 ≤ object.size) && decide (object.size ≤ 65536))
  guard (spanBytes object ⟨0, 7⟩ == [0x7f, 0x45, 0x4c, 0x46, 2, 1, 1])
  guard (littleEndian object 16 2 == 1 && littleEndian object 18 2 == 62 &&
    littleEndian object 20 4 == 1 && littleEndian object 52 2 == 64 &&
    littleEndian object 56 2 == 0 && littleEndian object 58 2 == 64)
  let start := littleEndian object 40 8
  let count := littleEndian object 60 2
  let namesId := littleEndian object 62 2
  guard (decide (64 ≤ start) && decide (count ≤ 32) && decide (namesId < count) &&
    within object ⟨start, count * 64⟩)
  let sectionAt := fun i => readSection object (start + i * 64)
  let names := sectionAt namesId
  guard (names.kind == 3 && within object names.span)
  let indices := List.range count
  let textId ← uniqueMatch indices (fun i => stringAt object names.span (sectionAt i).name textName)
  let text := sectionAt textId
  guard (text.kind == 1 && text.flags == 6 && text.span.size != 0 && within object text.span)
  guard (indices.all fun i =>
    let reloc := sectionAt i
    reloc.kind != 19 && ((reloc.kind != 4 && reloc.kind != 9) || reloc.target != textId))
  let symbolsId ← uniqueMatch indices (fun i => (sectionAt i).kind == 2)
  let symbols := sectionAt symbolsId
  guard (symbols.entrySize == 24 && symbols.span.size % 24 == 0 &&
    decide (symbols.span.size ≤ 32 * 24) && within object symbols.span && decide (symbols.link < count))
  let strings := sectionAt symbols.link
  guard (strings.kind == 3 && within object strings.span)
  let symbolAt := fun i => symbols.span.start + i * 24
  let index ← uniqueMatch (List.range (symbols.span.size / 24)) (fun i =>
    stringAt object strings.span (littleEndian object (symbolAt i) 4) symbolName)
  let offset := symbolAt index
  guard (object.read (offset + 4) == 18 && object.read (offset + 5) == 0 &&
    littleEndian object (offset + 6) 2 == textId && littleEndian object (offset + 8) 8 == 0 &&
    littleEndian object (offset + 16) 8 == text.span.size)
  some (spanBytes object text.span)

end HumMajorityElf
