open Lean Elab Term

/-- Embed the exact file byte slice as Lean Nat literals. Interpretation as
    unsigned little-endian masks is in the kernel-reduced SortAdapter. -/
elab "layer_bytes% " file:str offset:num count:num : term => do
  let path := System.FilePath.mk file.getString
  let raw ← IO.FS.readBinFile path
  let start := offset.getNat
  let stop := start + count.getNat
  if stop > raw.size then
    throwError "byte slice outside {file.getString}: {start}..{stop}"
  return Lean.toExpr ((raw.data.extract start stop).toList.map UInt8.toNat)
